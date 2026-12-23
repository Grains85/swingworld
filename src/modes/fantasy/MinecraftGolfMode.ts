import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { MINECRAFT_GOLF_HOLES as REAL_LAYOUT_HOLES } from "./course/realCourses/minecraftGolf";
import { withBlockWorld } from "./course/blockField";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
// ...and each hole is then set in a Block World of its own: a biome, a tee on a tower (blockField.ts).
export const MINECRAFT_GOLF_HOLES = withBlockWorld(REAL_LAYOUT_HOLES, "minecraft-golf");


export class MinecraftGolfMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "minecraft-golf",
      aaaPreset: "blocks-fantasy",
      hudTheme: {
        worldClass: "minecraft-golf",
        badgeEmoji: "🧱",
        titleSv: "Blockvärlden",
        titleEn: "Block World",
        accent: "#4ade80",
        accentSoft: "rgba(74, 222, 128, 0.24)",
        bgTint: "rgba(18, 42, 22, 0.72)",
      },
      holes: MINECRAFT_GOLF_HOLES,
      ballColor: 0x4ade80,
    });
  }
}
