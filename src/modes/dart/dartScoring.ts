/**
 * Pure regulation dartboard scoring, checkout calculator, trajectory plane
 * intersection, and 501 / 301 / Free-practice match state machine.
 * Zero Three.js dependencies so Node can unit-test every rule directly.
 */

export const SECTOR_ORDER = [
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
] as const;

/**
 * Official PDC / WDF regulation dartboard ring radii, normalized to the outer
 * edge of the double ring (170 mm = 1.0).
 */
export const DART_RINGS = {
  innerBull: 6.35 / 170,
  outerBull: 15.9 / 170,
  tripleInner: 99.0 / 170,
  tripleOuter: 107.0 / 170,
  doubleInner: 162.0 / 170,
  doubleOuter: 1.0,
  catchOuter: 225.0 / 170,
} as const;

export type DartRing =
  | "inner-bull"
  | "outer-bull"
  | "triple"
  | "double"
  | "single"
  | "miss";

export type DartHit = {
  segment: number;
  ring: DartRing;
  multiplier: 0 | 1 | 2 | 3;
  points: number;
  label: string;
  /** Local board impact coordinates in meters relative to bullseye center. */
  x: number;
  y: number;
  /** Distance from bullseye normalized to doubleOuter (1.0 = edge of double ring). */
  radiusRatio: number;
};

export type DartGameFormat = "501" | "301" | "free";

export type Vec3Like = { x: number; y: number; z: number };

/**
 * Score an impact at local board coordinates (x, y) relative to bullseye center.
 * +y is straight up (12 o'clock = sector 20), +x is right (3 o'clock = sector 6).
 */
export function scoreDartHit(
  x: number,
  y: number,
  boardRadius: number,
): DartHit {
  const safeRadius = Math.max(boardRadius, 1e-6);
  const r = Math.hypot(x, y);
  const radiusRatio = r / safeRadius;

  if (radiusRatio <= DART_RINGS.innerBull) {
    return {
      segment: 25,
      ring: "inner-bull",
      multiplier: 2,
      points: 50,
      label: "BULL",
      x,
      y,
      radiusRatio,
    };
  }

  if (radiusRatio <= DART_RINGS.outerBull) {
    return {
      segment: 25,
      ring: "outer-bull",
      multiplier: 1,
      points: 25,
      label: "25",
      x,
      y,
      radiusRatio,
    };
  }

  if (radiusRatio > DART_RINGS.doubleOuter) {
    return {
      segment: 0,
      ring: "miss",
      multiplier: 0,
      points: 0,
      label: "MISS",
      x,
      y,
      radiusRatio,
    };
  }

  // Clockwise angle from 12 o'clock (+y axis)
  const sectorStep = (Math.PI * 2) / 20;
  let angle = Math.atan2(x, y);
  if (angle < 0) angle += Math.PI * 2;
  const shifted = (angle + sectorStep * 0.5) % (Math.PI * 2);
  const sectorIndex = Math.floor(shifted / sectorStep) % 20;
  const segment = SECTOR_ORDER[sectorIndex];

  if (radiusRatio >= DART_RINGS.doubleInner) {
    return {
      segment,
      ring: "double",
      multiplier: 2,
      points: segment * 2,
      label: "D" + segment,
      x,
      y,
      radiusRatio,
    };
  }

  if (
    radiusRatio >= DART_RINGS.tripleInner &&
    radiusRatio <= DART_RINGS.tripleOuter
  ) {
    return {
      segment,
      ring: "triple",
      multiplier: 3,
      points: segment * 3,
      label: "T" + segment,
      x,
      y,
      radiusRatio,
    };
  }

  return {
    segment,
    ring: "single",
    multiplier: 1,
    points: segment,
    label: "S" + segment,
    x,
    y,
    radiusRatio,
  };
}

/**
 * Exact segment-plane intersection for a golf ball moving from p0 -> p1 across z = planeZ.
 * Prevents fast shots from ever tunneling through the dartboard.
 */
export function intersectTrajectoryPlane(
  p0: Vec3Like,
  p1: Vec3Like,
  planeZ: number,
): { t: number; x: number; y: number; z: number } | null {
  const dz = p1.z - p0.z;
  if (Math.abs(dz) < 1e-9) return null;
  // Require crossing from front (z >= planeZ) to back (z <= planeZ)
  if (p0.z < planeZ && p1.z < planeZ) return null;
  if (p0.z > planeZ && p1.z > planeZ) return null;
  const t = (planeZ - p0.z) / dz;
  if (t < 0 || t > 1) return null;
  return {
    t,
    x: p0.x + (p1.x - p0.x) * t,
    y: p0.y + (p1.y - p0.y) * t,
    z: planeZ,
  };
}

// ---------------------------------------------------------------------------
// Checkout Suggestion Engine (supports Double-Out and Straight-Out)
// ---------------------------------------------------------------------------

type TargetOption = { label: string; points: number; isDouble: boolean; priority: number };

function buildTargetTable(): TargetOption[] {
  const list: TargetOption[] = [];
  // Preferred doubles order for finishing (D20, D16, D18, D12, D10, D8, D4, BULL, then rest)
  const preferredDoubles = [20, 16, 18, 12, 10, 8, 4, 14, 6, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
  for (let i = 0; i < preferredDoubles.length; i++) {
    const s = preferredDoubles[i];
    list.push({ label: "D" + s, points: s * 2, isDouble: true, priority: 100 - i });
  }
  list.push({ label: "BULL", points: 50, isDouble: true, priority: 82 });

  // Triples (20 down to 1)
  for (let s = 20; s >= 1; s--) {
    list.push({ label: "T" + s, points: s * 3, isDouble: false, priority: 70 + s });
  }
  // Outer bull
  list.push({ label: "25", points: 25, isDouble: false, priority: 55 });
  // Singles (20 down to 1)
  for (let s = 20; s >= 1; s--) {
    list.push({ label: "S" + s, points: s, isDouble: false, priority: 30 + s });
  }
  return list;
}

const ALL_TARGETS = buildTargetTable();
const DOUBLE_FINISHES = ALL_TARGETS.filter((t) => t.isDouble).sort((a, b) => b.priority - a.priority);
const SETUP_TARGETS = ALL_TARGETS.slice().sort((a, b) => b.points - a.points || b.priority - a.priority);

/**
 * Returns an optimal PDC-style checkout route for the remaining score with the
 * given number of darts left in the visit (1..3), or null if no checkout exists.
 */
export function getCheckoutSuggestion(
  remaining: number,
  dartsLeft: number,
  doubleOut: boolean,
): string[] | null {
  if (remaining <= 0 || dartsLeft <= 0) return null;
  if (doubleOut && (remaining > 170 || remaining === 1)) return null;
  if (!doubleOut && remaining > 180) return null;

  const finishers = doubleOut ? DOUBLE_FINISHES : SETUP_TARGETS;

  // 1-dart finish
  for (const f of finishers) {
    if (f.points === remaining) return [f.label];
  }
  if (dartsLeft === 1) return null;

  // 2-dart finish
  let best2: { route: string[]; score: number } | null = null;
  for (const a of SETUP_TARGETS) {
    const rem1 = remaining - a.points;
    if (rem1 <= 0) continue;
    for (const f of finishers) {
      if (f.points === rem1) {
        const rank = f.priority * 10 + a.priority;
        if (!best2 || rank > best2.score) {
          best2 = { route: [a.label, f.label], score: rank };
        }
      }
    }
  }
  if (best2) return best2.route;
  if (dartsLeft === 2) return null;

  // 3-dart finish
  let best3: { route: string[]; score: number } | null = null;
  for (const a of SETUP_TARGETS) {
    if (a.points < 20 && remaining > 80) continue;
    const rem1 = remaining - a.points;
    if (rem1 <= 1 && doubleOut) continue;
    if (rem1 <= 0) continue;
    for (const b of SETUP_TARGETS) {
      const rem2 = rem1 - b.points;
      if (rem2 <= 0) continue;
      for (const f of finishers) {
        if (f.points === rem2) {
          const rank = f.priority * 20 + a.points * 3 + b.priority;
          if (!best3 || rank > best3.score) {
            best3 = { route: [a.label, b.label, f.label], score: rank };
          }
        }
      }
    }
  }
  return best3 ? best3.route : null;
}

// ---------------------------------------------------------------------------
// Match State Machine (501, 301, Free Practice)
// ---------------------------------------------------------------------------

export type DartMatchState = {
  format: DartGameFormat;
  doubleOut: boolean;
  startScore: number;
  remaining: number;
  totalPoints: number;
  visitNumber: number;
  visitStartRemaining: number;
  visitDarts: DartHit[];
  visitScore: number;
  visitComplete: boolean;
  busted: boolean;
  checkedOut: boolean;
  totalDarts: number;
  completedVisits: number;
  bestVisit: number;
  bullCount: number;
  tripleCount: number;
  doubleCount: number;
  missCount: number;
  radiusSum: number;
  lastHit: DartHit | null;
};

export type DartShotResolution = {
  hit: DartHit;
  busted: boolean;
  checkedOut: boolean;
  visitEnded: boolean;
  is180: boolean;
  isTonPlus: boolean;
  visitTotal: number;
};

export function createDartMatch(
  format: DartGameFormat = "501",
  doubleOut = true,
): DartMatchState {
  const startScore = format === "501" ? 501 : format === "301" ? 301 : 0;
  return {
    format,
    doubleOut,
    startScore,
    remaining: startScore,
    totalPoints: 0,
    visitNumber: 1,
    visitStartRemaining: startScore,
    visitDarts: [],
    visitScore: 0,
    visitComplete: false,
    busted: false,
    checkedOut: false,
    totalDarts: 0,
    completedVisits: 0,
    bestVisit: 0,
    bullCount: 0,
    tripleCount: 0,
    doubleCount: 0,
    missCount: 0,
    radiusSum: 0,
    lastHit: null,
  };
}

/**
 * Starts the next 3-dart visit (clearing visitDarts & bust flag).
 */
export function startNextVisit(state: DartMatchState): void {
  if (state.checkedOut) return;
  state.visitNumber += 1;
  state.visitStartRemaining = state.remaining;
  state.visitDarts = [];
  state.visitScore = 0;
  state.visitComplete = false;
  state.busted = false;
}

/**
 * Applies a scored dart hit to the current match state.
 * If the previous visit already ended (3 darts or bust), automatically rolls into the next visit.
 */
export function applyDartHit(
  state: DartMatchState,
  hit: DartHit,
): DartShotResolution {
  if (state.checkedOut) {
    // Auto-reset if player shoots again after checkout
    const fresh = createDartMatch(state.format, state.doubleOut);
    Object.assign(state, fresh);
  } else if (state.visitComplete) {
    startNextVisit(state);
  }

  state.totalDarts += 1;
  state.lastHit = hit;
  state.radiusSum += hit.radiusRatio;

  if (hit.ring === "inner-bull" || hit.ring === "outer-bull") state.bullCount += 1;
  else if (hit.ring === "triple") state.tripleCount += 1;
  else if (hit.ring === "double") state.doubleCount += 1;
  else if (hit.ring === "miss") state.missCount += 1;

  state.visitDarts.push(hit);

  if (state.format === "free") {
    state.totalPoints += hit.points;
    state.visitScore += hit.points;
    const visitEnded = state.visitDarts.length >= 3;
    if (visitEnded) {
      state.visitComplete = true;
      state.completedVisits += 1;
      if (state.visitScore > state.bestVisit) state.bestVisit = state.visitScore;
    }
    return {
      hit,
      busted: false,
      checkedOut: false,
      visitEnded,
      is180: visitEnded && state.visitScore === 180,
      isTonPlus: visitEnded && state.visitScore >= 100 && state.visitScore < 180,
      visitTotal: state.visitScore,
    };
  }

  // 501 / 301 countdown rules
  const nextRemaining = state.remaining - hit.points;
  const isDoubleFinish = hit.ring === "double" || hit.ring === "inner-bull";
  const isBust =
    nextRemaining < 0 ||
    (state.doubleOut && nextRemaining === 1) ||
    (state.doubleOut && nextRemaining === 0 && !isDoubleFinish);

  if (isBust) {
    state.remaining = state.visitStartRemaining;
    state.visitScore = 0;
    state.busted = true;
    state.visitComplete = true;
    state.completedVisits += 1;
    return {
      hit,
      busted: true,
      checkedOut: false,
      visitEnded: true,
      is180: false,
      isTonPlus: false,
      visitTotal: 0,
    };
  }

  state.remaining = nextRemaining;
  state.visitScore += hit.points;
  state.totalPoints += hit.points;

  if (nextRemaining === 0) {
    state.checkedOut = true;
    state.visitComplete = true;
    state.completedVisits += 1;
    if (state.visitScore > state.bestVisit) state.bestVisit = state.visitScore;
    return {
      hit,
      busted: false,
      checkedOut: true,
      visitEnded: true,
      is180: state.visitScore === 180,
      isTonPlus: state.visitScore >= 100,
      visitTotal: state.visitScore,
    };
  }

  const visitEnded = state.visitDarts.length >= 3;
  if (visitEnded) {
    state.visitComplete = true;
    state.completedVisits += 1;
    if (state.visitScore > state.bestVisit) state.bestVisit = state.visitScore;
  }

  return {
    hit,
    busted: false,
    checkedOut: false,
    visitEnded,
    is180: visitEnded && state.visitScore === 180,
    isTonPlus: visitEnded && state.visitScore >= 100 && state.visitScore < 180,
    visitTotal: state.visitScore,
  };
}

/** Three-dart average across all darts thrown in the match. */
export function getThreeDartAverage(state: DartMatchState): number {
  if (state.totalDarts === 0) return 0;
  return (state.totalPoints / state.totalDarts) * 3;
}

/** Mean normalized radius from bullseye (0 = dead center, 1.0 = double ring edge). */
export function getMeanDispersionRatio(state: DartMatchState): number {
  if (state.totalDarts === 0) return 0;
  return state.radiusSum / state.totalDarts;
}
