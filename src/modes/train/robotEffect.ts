export type RobotEffect = "normal" | "bomb" | "tnt" | "vortex";

export function robotEffect(roll: number): RobotEffect {
  return roll < .01 ? "tnt" : roll < .05 ? "vortex" : roll < .25 ? "bomb" : "normal";
}
