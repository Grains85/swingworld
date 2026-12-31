export type RobotEffect = "normal" | "bomb" | "tnt";

export function robotEffect(roll: number): RobotEffect {
  return roll < .05 ? "tnt" : roll < .25 ? "bomb" : "normal";
}
