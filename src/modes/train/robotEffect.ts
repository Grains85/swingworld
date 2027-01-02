export type RobotEffect = "normal" | "bomb" | "tnt" | "vortex" | "rainbow";

export function robotEffect(roll: number): RobotEffect {
  // Split the existing 5% field-clear chance evenly between the two effects.
  if (roll < .025) return "tnt";
  if (roll < .05) return "vortex";
  if (roll < .25) return "bomb";
  return roll >= .30 && roll < .35 ? "rainbow" : "normal";
}
