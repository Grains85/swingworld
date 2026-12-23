import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { GALEKIN_MINECRAFT_HOLES as REAL_LAYOUT_HOLES } from "./course/realCourses/galekinMinecraft";
import { withBlockWorld } from "./course/blockField";

/**
 * Kingdom of Galekin — Minecraft (18 Holes · Par 72 · 6,197 m)
 *
 * Inspired by the iconic medieval fantasy Minecraft map "Kingdom of Galekin":
 * coastal citadel, Galekin Keep, stone river bridge, harbor & lighthouse,
 * windmill meadows, blacksmith village, waterfall ravine, mountain fortress,
 * desert temple & oasis island green, redstone mine, mesa canyon, birch valley,
 * Nether portal ridge, castle gardens, dragon's crag, and the royal avenue.
 *
 * Supports all 4 Swingworld visual styles live:
 *   - Block (voxel trees, blocky clouds & crisp pixel-art aesthetic)
 *   - Sommar (photorealistic summer terrain, sky, botanical forest & Galekin landmarks)
 *   - Höst (photorealistic golden-autumn foliage & Galekin landmarks)
 *   - Tecknat (vibrant stylized storybook look + wandering voxel wildlife)
 */
// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
// ...and each hole is then set in a Block World of its own: a biome, a tee on a tower (blockField.ts).
export const GALEKIN_MINECRAFT_HOLES = withBlockWorld(REAL_LAYOUT_HOLES, "galekin-minecraft");


export class GalekinMinecraftMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "galekin-minecraft",
      aaaPreset: "blocks-fantasy",
      defaultVisualStyle: "block",
      hudTheme: {
        worldClass: "fantasy-galekin-minecraft",
        badgeEmoji: "⛏️",
        titleSv: "Kingdom of Galekin",
        titleEn: "Kingdom of Galekin",
        accent: "#10b981",
        accentSoft: "rgba(16, 185, 129, 0.35)",
        bgTint: "rgba(14, 30, 22, 0.86)",
      },
      holes: GALEKIN_MINECRAFT_HOLES,
      ballColor: 0xffffff,
    });
  }
}
