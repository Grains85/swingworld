// Shift + click in mini-golf: putt straight towards the clicked point with the strength to stop there.
import {
  BALL_R, CUP, FRICTION, G, MAX_SPEED, SAND_FRICTION,
  clearWay, insideAny, newBall, stepBall, strike, STEP, wallsOf, predictionHole,
  type Hole, type Outcome,
} from "./physics";

export type ClickPutt = { heading: number; speed: number };

/** Where the line from the ball to a point outside the lane leaves the lane. */
export function laneEdge(hole: Hole, x: number, z: number, tx: number, tz: number): [number, number] {
  const dx = tx - x, dz = tz - z;
  let first = Infinity;
  for (const ring of hole.outlines) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ex = b[0] - a[0], ez = b[1] - a[1];
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-12) continue;
      const ax = a[0] - x, az = a[1] - z;
      const u = (ax * ez - az * ex) / den;
      const vv = (ax * dz - az * dx) / (ex * dz - ez * dx);
      if (u >= 0 && u <= 1 && vv >= -1e-8 && vv <= 1 + 1e-8 && u < first) first = u;
    }
  }
  if (!Number.isFinite(first)) {
    // The ball may already be just outside its outline: walk the line and take the last playable point.
    let last = 0;
    for (let i = 0; i <= 200; i++) {
      const u = i / 200;
      if (insideAny(hole.outlines, x + dx * u, z + dz * u)) last = u;
      else if (last > 0 || u > 0) {
        if (insideAny(hole.outlines, x + dx * Math.max(0, u - 0.005), z + dz * Math.max(0, u - 0.005))) { first = u; break; }
      }
    }
    if (!Number.isFinite(first)) first = last;
  }
  const len = Math.hypot(dx, dz) || 1;
  let stop = Math.max(0, first * len - BALL_R);
  // At a slant the ball meets the wall sooner than one radius before the boundary: find where its
  // circumference first touches the border it is heading for.
  const ex = x + dx * first, ez = z + dz * first;
  let crossed: { ax: number; az: number; bx: number; bz: number } | null = null;
  let nearest = Infinity;
  for (const w of wallsOf(hole)) {
    const wx = w.bx - w.ax, wz = w.bz - w.az, l2 = wx * wx + wz * wz;
    const u = l2 ? Math.max(0, Math.min(1, ((ex - w.ax) * wx + (ez - w.az) * wz) / l2)) : 0;
    const d = Math.hypot(ex - w.ax - wx * u, ez - w.az - wz * u);
    if (d < nearest) { nearest = d; crossed = w; }
  }
  if (crossed && Number.isFinite(first)) {
    const ux = dx / len, uz = dz / len;
    const w = crossed;
    const wx = w.bx - w.ax, wz = w.bz - w.az, l = Math.hypot(wx, wz);
    if (l > 0) {
      const nx = -wz / l, nz = wx / l;
      const side = (x - w.ax) * nx + (z - w.az) * nz;
      const toward = ux * nx + uz * nz;
      const target = side >= 0 ? BALL_R : -BALL_R;
      if (Math.abs(side) > BALL_R && Math.abs(toward) > 1e-8) {
        const s = (target - side) / toward;
        if (s >= 0 && s < stop + BALL_R && s >= first * len - 4 * BALL_R) stop = s;
      }
    }
  }
  return [x + dx / len * stop, z + dz / len * stop];
}

const clampSpeed = (v: number): number => Math.max(0.3, Math.min(MAX_SPEED, v));

/** Strength for a straight roll over the same ground, ignoring walls, used when the ball will bounce. */
function straightStrength(hole: Hole, x: number, z: number, tx: number, tz: number, now: number): number {
  const dist = Math.hypot(tx - x, tz - z);
  const n = Math.max(4, Math.ceil(dist / 0.25));
  let energy = 0;
  let prev = hole.height(x, z, now);
  let min = 0;
  for (let i = 1; i <= n; i++) {
    const f = (i - 0.5) / n;
    const px = x + (tx - x) * f, pz = z + (tz - z) * f;
    energy += 2 * (insideAny(hole.sand, px, pz) ? SAND_FRICTION : FRICTION) * dist / n;
    const y = hole.height(x + (tx - x) * i / n, z + (tz - z) * i / n, now);
    if (Math.abs(y - prev) < 0.5) energy += 2 * G * (y - prev);
    prev = y;
    // every point on the way must be reached
    if (energy > min) min = energy;
  }
  return clampSpeed(Math.sqrt(Math.max(0.09, min)));
}

type Trial = { speed: number; o: Outcome; distance: number; progress: number; peak: number; deviated: boolean; pipe: number };
const predictions = new WeakMap<Hole, { now: number; hole: Hole }>();
const cache = new WeakMap<Hole, Map<string, ClickPutt>>();

/** A line to a point beside the destination wall is still free if its centre crosses nothing before it. */
function edgeClear(hole: Hole, x: number, z: number, tx: number, tz: number): boolean {
  const d = Math.hypot(tx - x, tz - z);
  const n = Math.max(1, Math.ceil(d / 0.1));
  for (let i = 1; i <= n; i++) {
    const f = Math.max(0, (i / n) * d - 0.02) / Math.max(d, 1e-9);
    const px = x + (tx - x) * f, pz = z + (tz - z) * f;
    if (!insideAny(hole.outlines, px, pz) || insideAny(hole.islands, px, pz) || insideAny(hole.water, px, pz)) return false;
  }
  return !hole.bumpers.some((b) => {
    const u = Math.max(0, Math.min(1, ((b.x - x) * (tx - x) + (b.z - z) * (tz - z)) / Math.max(d * d, 1e-9)));
    return Math.hypot(x + (tx - x) * u - b.x, z + (tz - z) * u - b.z) < b.r + BALL_R * 0.9;
  });
}

export function solveClickPutt(hole: Hole, x: number, z: number, tx: number, tz: number, now: number, wantsCup: boolean, toEdge = false): ClickPutt {
  const started = performance.now();
  let fallback: ClickPutt = { heading: Math.atan2(tx - x, -(tz - z)), speed: straightStrength(hole, x, z, tx, tz, now) };
  try {
    return searchClickPutt(hole, x, z, tx, tz, now, wantsCup, toEdge, started, (p) => { fallback = p; });
  } catch (e) {
    if (e === TIME_UP) return fallback;
    throw e;
  }
}

const TIME_UP = {};
const BUDGET_MS = 25;

function searchClickPutt(hole: Hole, x: number, z: number, tx: number, tz: number, now: number, wantsCup: boolean, toEdge: boolean, started: number, remember: (p: ClickPutt) => void): ClickPutt {
  let map = cache.get(hole);
  if (!map) { map = new Map(); cache.set(hole, map); }
  // Moving parts depend on the clock; on still holes the same putt can be reused exactly.
  const moving = hole.movers(now).length > 0 || hole.movers(now + 1).length > 0;
  const key = [x, z, tx, tz, wantsCup ? 1 : 0, toEdge ? 1 : 0, moving ? now : 0].join(",");
  const cached = map.get(key);
  if (cached) return { ...cached };
  const save = (p: ClickPutt): ClickPutt => {
    if (map!.size >= 64) map!.delete(map!.keys().next().value as string);
    map!.set(key, { ...p });
    return p;
  };

  // Every trial starts at the same clock time: compute where moving obstacles are only once per instant.
  // Pointer hover and the click that follows it can share the same instant.
  let sim = hole;
  if (moving) {
    const last = predictions.get(hole);
    if (last && last.now === now) sim = last.hole;
    else {
      sim = predictionHole(hole);
      predictions.set(hole, { now, hole: sim });
    }
  }
  const dist = Math.hypot(tx - x, tz - z);
  const heading = Math.atan2(tx - x, -(tz - z));
  const run = (h: number, speed: number): Trial => {
    // Checked between simulated putts; when time is up, return the best putt found so far.
    if (performance.now() - started >= BUDGET_MS) throw TIME_UP;
    const b = newBall(hole, x, z, now);
    strike(b, h, speed);
    const ux = Math.sin(h), uz = -Math.cos(h);
    let t = now;
    let maxProgress = 0;
    let deviated = false;
    let pipe = -1;
    for (let i = 0; i < 240 * 8; i++) {
      t += STEP;
      stepBall(sim, b, t, CUP);
      if (b.state === "pipe" && pipe < 0) pipe = b.pipe;
      if (b.state === "loop" || b.state === "pipe") deviated = true;
      if (!deviated) {
        const along = (b.x - x) * ux + (b.z - z) * uz;
        const side = Math.abs((b.x - x) * uz - (b.z - z) * ux);
        if (along + 0.04 < maxProgress || side > 0.35) deviated = true;
        else if (along > maxProgress) maxProgress = along;
      }
      if (b.state === "rest" || b.state === "water" || b.state === "hole") break;
    }
    const state = b.state === "water" ? "water" : b.state === "hole" ? "hole" : "rest";
    const o: Outcome = { state, x: b.x, z: b.z, t: b.t };
    return { speed, o, peak: maxProgress, distance: Math.hypot(b.x - tx, b.z - tz) + (state === "water" ? 5 : 0), progress: (b.x - x) * ux + (b.z - z) * uz, deviated, pipe };
  };

  const estimated = straightStrength(hole, x, z, tx, tz, now);
  let best: Trial | null = null;
  const trials: Trial[] = [];
  const consider = (speed: number): Trial => {
    speed = clampSpeed(speed);
    const existing = trials.find((q) => Math.abs(q.speed - speed) < 1e-9);
    if (existing) return existing;
    const q = run(heading, speed);
    trials.push(q);
    if (!best || q.distance < (best as Trial).distance - 1e-6) {
      best = q;
      remember({ heading, speed: q.speed });
    }
    return q;
  };

  const clear = clearWay(hole, x, z, tx, tz) || (toEdge && edgeClear(hole, x, z, tx, tz));

  const tunnel = hole.pipes.findIndex((p) => Math.hypot(p.x - tx, p.z - tz) <= p.r);
  if (!clear && (tunnel < 0 || wantsCup)) {
    // Wall or obstacle in the way: putt straight towards the point with the strength for that distance.
    // The ball then bounces naturally.
    return save({ heading, speed: estimated });
  }

  if (wantsCup) {
    // Try the estimated strength and nearby strengths first, then the whole range along the same line.
    const order = [1, 1.08, 0.94, 1.16, 1.25, 1.36, 0.86, 1.5, 1.7, 2];
    for (const k of order) {
      const q = consider(estimated * k);
      if (q.o.state === "hole") return save({ heading, speed: q.speed });
    }
    for (let i = 0; i <= 24; i++) {
      const q = consider(0.6 + (MAX_SPEED - 0.6) * i / 24);
      if (q.o.state === "hole") return save({ heading, speed: q.speed });
    }
    return save({ heading, speed: (best as Trial | null)?.speed ?? estimated });
  }

  // A click on a tunnel entrance means go into that tunnel, not stop at its mouth.
  if (tunnel >= 0) {
    let entered: number | null = null;
    for (let i = 0; i <= 24; i++) {
      // Start near the energy needed to reach the entrance. On flat felt
      // 85% and 92% speed stop at just 72% and 85% of the distance.
      // Keep those trials for downhill approaches after the stronger shots.
      const probe = (i + 2) % 25;
      const speed = clampSpeed(estimated * (0.85 + probe * 0.07));
      const q = consider(speed);
      if (q.pipe === tunnel) { entered = q.speed; break; }
    }
    if (entered !== null) return save({ heading, speed: entered });
  }

  if (!clear) return save({ heading, speed: estimated });

  let lo = 0.3, hi = MAX_SPEED;
  let q = consider(estimated);
  const good = (tolerance: number): boolean => (best as Trial | null) !== null && (best as Trial).distance <= tolerance;
  // If the shot reached the slope but rolled back, more strength can
  // increase the miss. Find the strongest putt that still holds its line
  // before spending the remaining time searching beyond the slope.
  if (!good(0.08) && q.peak >= dist - 0.1 && q.progress < q.peak - 0.04 && q.o.state === "rest") {
    let rollsBack = q.speed;
    let holds = 0.3;
    for (let i = 0; i < 7; i++) {
      const probe = consider((holds + rollsBack) / 2);
      if (probe.distance <= 0.08) return save({ heading, speed: probe.speed });
      if (probe.peak - probe.progress > 0.015 || probe.o.state !== "rest") rollsBack = probe.speed;
      else holds = probe.speed;
    }
  }

  // Bracket the strength near the estimate, then alternate between interpolation and bisection.
  // This finds regular rolls in fewer simulations than always halving the whole speed range.
  let lowProgress: number | null = null, highProgress: number | null = null;
  const mark = (v: Trial): void => {
    if (v.progress < dist) { lo = v.speed; lowProgress = v.progress; }
    else { hi = v.speed; highProgress = v.progress; }
  };
  mark(q);
  let bracketStep = 0.35;
  for (let i = 0; i < 5 && !good(0.025) && (lowProgress === null || highProgress === null); i++) {
    const next = q.progress < dist ? Math.min(MAX_SPEED, q.speed + bracketStep) : Math.max(0.3, q.speed - bracketStep);
    q = consider(next);
    mark(q);
    bracketStep *= 2;
  }
  for (let i = 0; i < 10 && !good(0.025); i++) {
    let next = (lo + hi) / 2;
    if (i % 2 === 0 && lowProgress !== null && highProgress !== null && highProgress > lowProgress) {
      const f = (dist - lowProgress) / (highProgress - lowProgress);
      next = lo + (hi - lo) * Math.max(0.1, Math.min(0.9, f));
    }
    q = consider(next);
    mark(q);
    // Stop this local search when the remaining interval is too narrow to change the result.
    if (hi - lo < 0.005) break;
  }

  if (!good(0.08)) {
    // Slopes and bounces make the resting point jump with speed. Search the whole range of strengths
    // along the same line, then refine around the closest results.
    const count = 24;
    for (let i = 0; i <= count && !good(0.05); i++) consider(0.3 + (MAX_SPEED - 0.3) * i / count);
    for (let round = 0; round < 3 && !good(0.04); round++) {
      const sorted = [...trials].sort((a, b) => a.distance - b.distance).slice(0, 3);
      const width = ((MAX_SPEED - 0.3) / count) / Math.pow(3, round);
      for (const c of sorted) {
        for (const f of [-0.66, -0.33, 0.33, 0.66]) consider(c.speed + f * width);
      }
    }
  }
  let b = best as Trial | null;
  // A click on the far side of a water gap asks for the jump. If no putt can stop there, take one that
  // lands safely on that side rather than one that rolls back down the ramp.
  if (b && b.distance > 0.3 && hole.water.length) {
    let gap = -1;
    const n = Math.ceil(dist / 0.1);
    for (let i = 1; i < n; i++) {
      if (insideAny(hole.water, x + (tx - x) * i / n, z + (tz - z) * i / n)) gap = dist * i / n;
    }
    if (gap >= 0 && b.progress < gap) {
      const across = trials.filter((q) => q.o.state !== "water" && q.progress >= gap).sort((a, c) => a.distance - c.distance);
      if (across.length) b = across[0];
    }
  }
  return save({ heading, speed: b ? b.speed : estimated });
}

/** Run a few unseen simulations while the player looks at the hole, so the first click is not the first use. */
export function prepareClickPutts(hole: Hole, x: number, z: number, now: number): void {
  const to = hole.route[1] ?? hole.cup;
  const h = Math.atan2(to[0] - x, -(to[1] - z));
  const tx = x + Math.sin(h) * 1.5, tz = z - Math.cos(h) * 1.5;
  const sim = predictionHole(hole);
  for (const speed of [1.5, 3, 5]) {
    const b = newBall(hole, x, z, now);
    strike(b, h, speed);
    let t = now;
    for (let i = 0; i < 240 * 6; i++) {
      t += STEP;
      stepBall(sim, b, t, CUP);
      if (b.state === "rest" || b.state === "water" || b.state === "hole") break;
    }
  }
  solveClickPutt(hole, x, z, tx, tz, now, false);
}
