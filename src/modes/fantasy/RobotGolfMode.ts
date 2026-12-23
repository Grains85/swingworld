import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { ROBOT_GOLF_HOLES } from "./course/realCourses/robotGolf";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { ROBOT_GOLF_HOLES };


export class RobotGolfMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "robot-golf",
      aaaPreset: "countryside-golden",
      hudTheme: {
        worldClass: "robot-golf",
        badgeEmoji: "🤖",
        titleSv: "Robotfabriken",
        titleEn: "Robot Factory",
        accent: "#06b6d4",
        accentSoft: "rgba(6, 182, 212, 0.24)",
        bgTint: "rgba(10, 32, 46, 0.84)",
      },
      holes: ROBOT_GOLF_HOLES,
      ballColor: 0x38bdf8,
    });
  }
}
