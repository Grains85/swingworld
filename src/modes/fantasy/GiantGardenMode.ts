import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { GIANT_GARDEN_HOLES } from "./course/realCourses/giantGarden";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { GIANT_GARDEN_HOLES };

/**
 * Jätteträdgården: you are the size of an ant, and the course is an ordinary back garden. Grass
 * stands tall as trees, the sandbox is the bunker, the paddling pool the water, and flowerpots,
 * a watering can, wellies and a garden gnome tower over the greens. Its own look, its own cast.
 */
export class GiantGardenMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "giant-garden",
      aaaPreset: "stadium-day",
      hudTheme: {
        worldClass: "giant-garden",
        badgeEmoji: "🐞",
        titleSv: "Jätteträdgården",
        titleEn: "Giant Garden",
        accent: "#f97316",
        accentSoft: "rgba(249, 115, 22, 0.24)",
        bgTint: "rgba(20, 44, 18, 0.72)",
      },
      holes: GIANT_GARDEN_HOLES,
      ballColor: 0xffffff,
    });
  }
}
