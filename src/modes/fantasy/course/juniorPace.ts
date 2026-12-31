/** Course-only distance control. Never change the player's chosen heading. */
export function juniorPuttSpeed(measured: number, cupPace: number, distance: number, edge: number): number {
  // Retain a little of the error on either side of the ideal pace. Keep
  // room to miss the cup, and use the actual exit along this putt's line.
  const length = Math.max(.05, distance);
  const target = Math.min(Math.max(.02, edge - .2),
    Math.max(length * .88, Math.min(length + 2, length * (measured / Math.max(.1, cupPace)) ** 2)));
  return Math.max(.1, cupPace * Math.sqrt(target / length));
}

export function greenExit(x: number, z: number, dx: number, dz: number,
  green: (x: number, z: number) => boolean): number {
  const size = Math.hypot(dx, dz) || 1;
  for (let i = 1; i <= 320; i++) {
    const d = i * .2;
    if (!green(x + dx * d / size, z + dz * d / size)) return d;
  }
  return 64;
}

/** Preserve a well struck approach. Limit the existing boost on short
 * swings to three times the measured total and taper it near the pin.
 * The callback models flight AND rollout, rather than assuming speed².
 */
export function juniorApproachSpeed(measured: number, boosted: number, total: number | undefined,
  pin: number, back: number, predict: (speed: number) => number): number {
  const raw = total !== undefined && total > 0 ? total : predict(measured);
  const ceiling = Math.max(.2, Math.min(pin + Math.max(0, back - .8), raw * 3));
  const target = Math.min(ceiling, Math.max(raw, pin - Math.min(3, pin * .1)));
  const far = predict(boosted);
  if (far <= target) return boosted;
  let lo = 0, hi = boosted;
  // Search for a safe pace from below. Do not select an out-of-bounds
  // prediction as a "short" shot when the course ends behind the green.
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (predict(mid) <= target) lo = mid;
    else hi = mid;
  }
  return Math.max(.1, lo);
}
