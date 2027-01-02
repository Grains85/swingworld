export type RobotEffect = "normal" | "bomb" | "tnt" | "vortex" | "rainbow";

export function robotEffect(roll: number): RobotEffect {
  return roll < .01 ? "tnt" : roll < .05 ? "vortex" : roll < .25 ? "bomb" : roll >= .30 && roll < .35 ? "rainbow" : "normal";
}
