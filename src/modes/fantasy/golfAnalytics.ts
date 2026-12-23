// ============================================================================
// Launch-monitor style shot analytics (Trackman / GSPro inspired).
// Pure functions only - no DOM, no three.js - so they run in the Node tests.
// ============================================================================

export const M_TO_YD = 1.0936133;
export const MS_TO_MPH = 2.236936;

export type DistanceUnit = "m" | "yd";

export type AnalyticsShot = {
  index: number;
  club: string;
  carryM: number;
  totalM: number;
  /** Lateral miss at the carry point, metres. Negative = left of the target line. */
  offlineM: number;
  ballSpeedMs: number;
  launchDeg: number;
  /** Horizontal launch direction relative to the target line. Negative = left. */
  launchDirDeg: number;
  peakHeightM: number;
  backspinRpm: number;
  sidespinRpm: number;
  descentDeg: number;
  hangTimeS: number;
  /** Measured by the launch monitor when available. */
  clubSpeedMph?: number;
  clubPathDeg?: number;
  faceAngleDeg?: number;
  targetLabel?: string;
  targetMissM?: number;
  /** 0-100 practice score (Combine test). */
  score?: number;
};

export type Bilingual = { sv: string; en: string };

export function spinAxisDeg(backspinRpm: number, sidespinRpm: number): number {
  return (Math.atan2(sidespinRpm, Math.max(1, Math.abs(backspinRpm))) * 180) / Math.PI;
}

export function totalSpinRpm(backspinRpm: number, sidespinRpm: number): number {
  return Math.hypot(backspinRpm, sidespinRpm);
}

/** Sideways curve of the ball flight (m): where it landed versus where it started out. */
export function curveM(shot: Pick<AnalyticsShot, "carryM" | "offlineM" | "launchDirDeg">): number {
  const forward = Math.sqrt(Math.max(0, shot.carryM * shot.carryM - shot.offlineM * shot.offlineM));
  return shot.offlineM - Math.tan((shot.launchDirDeg * Math.PI) / 180) * forward;
}

/**
 * Names the shot shape the way a launch monitor does (right-handed naming):
 * start line (pull / push) + curvature (draw / fade, hook / slice).
 */
export function classifyShotShape(shot: Pick<AnalyticsShot, "carryM" | "offlineM" | "launchDirDeg">): Bilingual {
  if (shot.carryM < 8) return { sv: "Chip", en: "Chip" };
  const curve = curveM(shot);
  const curveDeg = (Math.atan2(curve, Math.max(1, shot.carryM)) * 180) / Math.PI;
  const start = shot.launchDirDeg;
  const startName = Math.abs(start) < 1.5 ? "" : start < 0 ? "Pull" : "Push";
  let curveName = "";
  if (Math.abs(curveDeg) >= 6) curveName = curveDeg < 0 ? "Hook" : "Slice";
  else if (Math.abs(curveDeg) >= 1.2) curveName = curveDeg < 0 ? "Draw" : "Fade";
  if (!startName && !curveName) return { sv: "Rak", en: "Straight" };
  const en = startName && curveName ? `${startName}-${curveName}` : startName || curveName;
  return { sv: en, en };
}

const TYPICAL_SMASH: Record<string, number> = { Driver: 1.48, "3W": 1.46, "5i": 1.38, "7i": 1.35, "9i": 1.3, PW: 1.25, SW: 1.18 };

/** Club head speed (mph): measured when the launch monitor reports it, otherwise estimated from ball speed. */
export function clubSpeedMph(shot: Pick<AnalyticsShot, "ballSpeedMs" | "club" | "clubSpeedMph">): { mph: number; estimated: boolean } {
  if (shot.clubSpeedMph && shot.clubSpeedMph > 5) return { mph: shot.clubSpeedMph, estimated: false };
  const smash = TYPICAL_SMASH[shot.club] ?? 1.36;
  return { mph: (shot.ballSpeedMs * MS_TO_MPH) / smash, estimated: true };
}

export function smashFactor(shot: Pick<AnalyticsShot, "ballSpeedMs" | "club" | "clubSpeedMph">): { value: number; estimated: boolean } {
  const cs = clubSpeedMph(shot);
  return { value: (shot.ballSpeedMs * MS_TO_MPH) / Math.max(1, cs.mph), estimated: cs.estimated };
}

/** Face-to-path (deg): the number that explains the curve. Only when the monitor measures club data. */
export function faceToPathDeg(shot: Pick<AnalyticsShot, "clubPathDeg" | "faceAngleDeg">): number | null {
  if (shot.clubPathDeg === undefined || shot.faceAngleDeg === undefined) return null;
  return shot.faceAngleDeg - shot.clubPathDeg;
}

export type ClubSummary = {
  club: string;
  count: number;
  avgCarryM: number;
  minCarryM: number;
  maxCarryM: number;
  sdCarryM: number;
  avgTotalM: number;
  avgOfflineM: number;
  sdOfflineM: number;
  avgBallSpeedMs: number;
  avgLaunchDeg: number;
  avgBackspinRpm: number;
  avgPeakM: number;
};

function mean(v: number[]): number {
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
}
function sd(v: number[]): number {
  if (v.length < 2) return 0;
  const m = mean(v);
  return Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length);
}

/** Bag mapping / gapping: one row per club in the order the clubs were first used. */
export function summariseClubs(shots: AnalyticsShot[], clubOrder: string[] = []): ClubSummary[] {
  const byClub = new Map<string, AnalyticsShot[]>();
  for (const s of shots) {
    const list = byClub.get(s.club);
    if (list) list.push(s);
    else byClub.set(s.club, [s]);
  }
  const order = [...clubOrder.filter((c) => byClub.has(c)), ...[...byClub.keys()].filter((c) => !clubOrder.includes(c))];
  return order.map((club) => {
    const list = byClub.get(club) ?? [];
    const carry = list.map((s) => s.carryM);
    const off = list.map((s) => s.offlineM);
    return {
      club,
      count: list.length,
      avgCarryM: mean(carry),
      minCarryM: Math.min(...carry),
      maxCarryM: Math.max(...carry),
      sdCarryM: sd(carry),
      avgTotalM: mean(list.map((s) => s.totalM)),
      avgOfflineM: mean(off),
      sdOfflineM: sd(off),
      avgBallSpeedMs: mean(list.map((s) => s.ballSpeedMs)),
      avgLaunchDeg: mean(list.map((s) => s.launchDeg)),
      avgBackspinRpm: mean(list.map((s) => s.backspinRpm)),
      avgPeakM: mean(list.map((s) => s.peakHeightM)),
    };
  });
}

/**
 * Combine-style accuracy score 0-100 for an approach shot: full marks on the pin,
 * 50 at a miss of ~9% of the distance (+2 m), zero at twice that.
 */
export function combineScore(missM: number, targetM: number): number {
  const zero = targetM * 0.18 + 4;
  return Math.max(0, Math.min(100, Math.round(100 * (1 - missM / zero))));
}

/** Long-drive score: carry counts, but only inside a 36 m wide grid (like a long-drive fairway). */
export function longDriveScore(carryM: number, offlineM: number): number {
  if (Math.abs(offlineM) > 18) return 0;
  return Math.max(0, Math.min(100, Math.round((carryM - 120) * 0.8)));
}

export function formatDistance(m: number, unit: DistanceUnit, digits = 1): string {
  return (unit === "yd" ? m * M_TO_YD : m).toFixed(digits);
}

/** Session export (one row per shot) that opens in Excel / Google Sheets. */
export function shotsToCsv(shots: AnalyticsShot[], unit: DistanceUnit = "m"): string {
  const u = unit;
  const head = [
    "shot", "club", `carry_${u}`, `total_${u}`, `offline_${u}`, "ball_speed_mph", "ball_speed_ms", "club_speed_mph", "club_speed_estimated", "smash",
    "launch_deg", "launch_dir_deg", "backspin_rpm", "sidespin_rpm", "spin_axis_deg", `apex_${u}`, "descent_deg", "hang_time_s", "club_path_deg", "face_angle_deg",
    "face_to_path_deg", "shape", "target", `target_miss_${u}`, "score",
  ];
  const rows = shots.map((s) => {
    const cs = clubSpeedMph(s);
    const ftp = faceToPathDeg(s);
    return [
      s.index, s.club, formatDistance(s.carryM, u), formatDistance(s.totalM, u), formatDistance(s.offlineM, u), (s.ballSpeedMs * MS_TO_MPH).toFixed(1), s.ballSpeedMs.toFixed(1),
      cs.mph.toFixed(1), cs.estimated ? "yes" : "no", smashFactor(s).value.toFixed(2), s.launchDeg.toFixed(1), s.launchDirDeg.toFixed(1), Math.round(s.backspinRpm), Math.round(s.sidespinRpm),
      spinAxisDeg(s.backspinRpm, s.sidespinRpm).toFixed(1), formatDistance(s.peakHeightM, u), s.descentDeg.toFixed(0), s.hangTimeS.toFixed(1),
      s.clubPathDeg === undefined ? "" : s.clubPathDeg.toFixed(1), s.faceAngleDeg === undefined ? "" : s.faceAngleDeg.toFixed(1), ftp === null ? "" : ftp.toFixed(1),
      classifyShotShape(s).en, s.targetLabel ?? "", s.targetMissM === undefined ? "" : formatDistance(s.targetMissM, u), s.score ?? "",
    ].join(",");
  });
  return [head.join(","), ...rows].join("\n");
}

// ---------------------------------------------------------------------------
// Round statistics for course play (GSPro / tour style): fairways, greens, putts.
// ---------------------------------------------------------------------------

export type RoundSurface = "tee" | "fairway" | "rough" | "bunker" | "green" | "fringe" | "water" | "cliff" | string;

export type RoundShot = {
  player: number;
  hole: number;
  par: number;
  /** Stroke number of this shot on the hole (1 = tee shot). */
  stroke: number;
  startSurface: RoundSurface;
  endSurface: RoundSurface;
  totalM: number;
  distToPinAfterM: number;
};

export type RoundStatsSummary = {
  fairwaysHit: number;
  fairwaysPossible: number;
  greensInRegulation: number;
  holesPlayed: number;
  putts: number;
  longestDriveM: number;
  avgApproachProximityM: number | null;
};

export class RoundStats {
  private readonly players = new Map<number, { fir: number; firPossible: number; girHoles: Set<number>; holes: Set<number>; putts: number; longest: number; prox: number[]; onGreen: Set<number> }>();

  private get(player: number) {
    let p = this.players.get(player);
    if (!p) {
      p = { fir: 0, firPossible: 0, girHoles: new Set(), holes: new Set(), putts: 0, longest: 0, prox: [], onGreen: new Set() };
      this.players.set(player, p);
    }
    return p;
  }

  private undoState: { player: number; fir: number; firPossible: number; girHoles: number[]; holes: number[]; putts: number; longest: number; prox: number[]; onGreen: number[] } | null = null;

  record(shot: RoundShot): void {
    const p = this.get(shot.player);
    this.undoState = { player: shot.player, fir: p.fir, firPossible: p.firPossible, girHoles: [...p.girHoles], holes: [...p.holes], putts: p.putts, longest: p.longest, prox: [...p.prox], onGreen: [...p.onGreen] };
    p.holes.add(shot.hole);
    if (shot.stroke === 1 && shot.par >= 4) {
      p.firPossible += 1;
      if (shot.endSurface === "fairway" || shot.endSurface === "green" || shot.endSurface === "fringe") p.fir += 1;
      if (shot.totalM > p.longest) p.longest = shot.totalM;
    }
    if (shot.startSurface === "green") p.putts += 1;
    if (shot.endSurface === "green" && !p.onGreen.has(shot.hole)) {
      p.onGreen.add(shot.hole);
      p.prox.push(shot.distToPinAfterM);
      if (shot.stroke <= shot.par - 2) p.girHoles.add(shot.hole);
    }
  }

  /** Take back the most recently recorded shot (mulligan). */
  undoLast(): void {
    const u = this.undoState;
    if (!u) return;
    this.players.set(u.player, { fir: u.fir, firPossible: u.firPossible, girHoles: new Set(u.girHoles), holes: new Set(u.holes), putts: u.putts, longest: u.longest, prox: u.prox, onGreen: new Set(u.onGreen) });
    this.undoState = null;
  }

  /** A conceded / gimme putt still counts as a putt. */
  addPutt(player: number): void {
    this.get(player).putts += 1;
  }

  summary(player: number): RoundStatsSummary {
    const p = this.get(player);
    return {
      fairwaysHit: p.fir,
      fairwaysPossible: p.firPossible,
      greensInRegulation: p.girHoles.size,
      holesPlayed: p.holes.size,
      putts: p.putts,
      longestDriveM: p.longest,
      avgApproachProximityM: p.prox.length ? p.prox.reduce((a, b) => a + b, 0) / p.prox.length : null,
    };
  }

  reset(): void {
    this.undoState = null;
    this.players.clear();
  }
}
