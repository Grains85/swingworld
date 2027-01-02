// Distance along the centre line. The finish is 32 m down the home straight.
export const DERBY_LAP = 224;
const straight = 48;
const bend = DERBY_LAP / 2 - straight;
const radius = bend / Math.PI;

export function derbyPoint(distance: number, lane = 0) {
  const d = ((distance + 32) % DERBY_LAP + DERBY_LAP) % DERBY_LAP;
  const back = d >= DERBY_LAP / 2;
  const s = back ? d - DERBY_LAP / 2 : d;
  const angle = Math.max(0, s - straight) / radius;
  const yaw = angle + (back ? Math.PI : 0);
  const x = (radius + lane) * Math.cos(yaw) - radius;
  const z = (back ? -16 : 32) + (back ? 1 : -1) * Math.min(s, straight)
    - (radius + lane) * Math.sin(yaw);
  return { x, z, yaw };
}
