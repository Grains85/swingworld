import type { CourseThemeId } from "../courseTypes";

type RGB = [number, number, number];
type Habitat = {
  elevation: number; bearing: number; warmth: number;
  deciduous: number; wind: number; summer: RGB; autumn: RGB; sand: RGB;
};
// Sun bearing is relative to play. The tint affects the rough, never the green,
// tee, path or ball. Keep the existing per-hole architecture, native trees and landmarks.
const habitat = (elevation: number, bearing: number, warmth: number, deciduous: number,
  wind: number, summer: RGB, autumn: RGB, sand: RGB): Habitat =>
  ({ elevation, bearing, warmth, deciduous, wind, summer, autumn, sand });

const habitats: Record<CourseThemeId, Habitat> = {
  "autumn-ridge": habitat(39, 1.03, 5300, .68, 1, [1,1,1], [1.32,.96,.71], [1,1,1]),
  "cliff-coast": habitat(47, -1.26, 5900, .34, 1, [1.18,1.08,.88], [1.34,1.02,.76], [1.12,1.14,1.21]),
  "old-heath": habitat(42, 1.42, 5530, .55, .7, [1.24,1.02,1.09], [1.42,.94,.88], [1.02,.92,.82]),
  "dino-safari": habitat(51, -.91, 5640, .24, .38, [.79,1.08,.94], [1.08,1.01,.71], [.86,.73,.60]),
  "pirate-island": habitat(54, 1.37, 5780, .18, 1, [1.02,1.16,.85], [1.23,1.12,.76], [1.19,1.16,1.06]),
  "magic-golf": habitat(44, -.76, 5500, .74, .36, [.93,1.04,1.16], [1.38,.83,1.04], [1.12,1.06,1.22]),
  "horse-golf": habitat(41, 1.15, 5410, .71, .55, [1.09,1.13,.89], [1.34,1.04,.64], [1.07,.97,.86]),
  "block-kingdom": habitat(48, .98, 5650, .64, .62, [1.04,1.09,.84], [1.42,.89,.65], [1.08,1.01,.86]),
  "block-valley": habitat(43, -1.19, 5810, .49, .85, [.92,1.04,1.09], [1.26,.98,.79], [.96,.99,1.12]),
  "giant-garden": habitat(50, .79, 5520, .69, .31, [.88,1.16,.79], [1.32,1.03,.62], [1.04,.86,.75]),
  "candy-land": habitat(51, -1.07, 5680, .67, .28, [1.09,1.04,1.14], [1.35,.93,1.08], [1.14,1.01,1.18]),
  "robot-golf": habitat(52, 1.17, 6180, .43, .48, [.83,.98,1.16], [1.17,.91,.92], [.90,.97,1.16]),
  "space-hop": habitat(46, -1.39, 6450, .28, .17, [.86,.90,1.24], [1.17,.81,1.15], [.78,.86,1.12]),
  "zombie-garden": habitat(40, 1.32, 5880, .81, .22, [.97,.92,.76], [1.22,.84,.59], [.79,.81,.76]),
};

export function seasonDesign(course: CourseThemeId, autumn: boolean) {
  const h = habitats[course];
  return {
    elevation: h.elevation - (autumn ? 3 : 0), bearing: h.bearing,
    kelvin: h.warmth - (autumn ? 310 : 0), deciduous: h.deciduous, wind: h.wind,
    rough: autumn ? h.autumn : h.summer, sand: h.sand,
  };
}
