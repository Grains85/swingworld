import { L } from "../../i18n/index";

export type FantasyPlayer = {
  hcp?: number;
  received?: number[];
  /** A missed hole is worth two points, never a fake stroke result. */
  missedHoles?: number[];
  joinedOn?: number;
  id: number;
  name: string;
  avatar: string;
  color: string;
  score: number;
  starsByHole: number[];
  strokesByHole: number[];
  totalStars: number;
  shotsTaken: number;
  bestShotPoints: number;
  combo: number;
};

export type FantasySession = {
  indexes?: number[];
  inactiveSeats?: Record<number, FantasyPlayer>;
  holesWon?: number[];
  players: FantasyPlayer[];
  activePlayerIndex: number;
  currentHole: number; // 0-indexed (0..totalHoles-1)
  totalHoles: number;
  holeCleared: boolean;
  roundFinished: boolean;
  shotsOnCurrentHole: number;
};

export type PodiumEntry = {
  rank: number;
  player: FantasyPlayer;
  awardSv: string;
  awardEn: string;
};

export type GolfScoreInfo = {
  sv: string;
  en: string;
  diff: number;
  stars: number;
  points: number;
};

const DEFAULT_AVATARS = ["🦄", "🦖", "🏴‍☠️", "🚀"];
const DEFAULT_COLORS = ["#f472b6", "#4ade80", "#38bdf8", "#facc15"];

export function createFantasySession(
  playerCount = 1,
  totalHoles = 18,
  customNames?: string[],
): FantasySession {
  const count = Math.max(1, Math.min(4, Math.round(playerCount)));
  const players: FantasyPlayer[] = [];
  for (let i = 0; i < count; i++) {
    const defaultName = L(`Spelare ${i + 1}`, `Player ${i + 1}`);
    players.push({
      id: i,
      name: customNames?.[i]?.trim() || defaultName,
      avatar: DEFAULT_AVATARS[i % DEFAULT_AVATARS.length],
      color: DEFAULT_COLORS[i % DEFAULT_COLORS.length],
      score: 0,
      starsByHole: new Array(totalHoles).fill(0),
      strokesByHole: new Array(totalHoles).fill(0),
      totalStars: 0,
      shotsTaken: 0,
      bestShotPoints: 0,
      combo: 0,
    });
  }
  return {
    players,
    activePlayerIndex: 0,
    currentHole: 0,
    totalHoles,
    holeCleared: false,
    roundFinished: false,
    shotsOnCurrentHole: 0,
  };
}

export function getActivePlayer(session: FantasySession): FantasyPlayer {
  return session.players[session.activePlayerIndex] ?? session.players[0];
}

export function getGolfScoreName(strokes: number, par: number): GolfScoreInfo {
  const s = Math.max(1, Math.round(strokes));
  const diff = s - par;
  if (s === 1) return { sv: "HOLE-IN-ONE! 🏆", en: "HOLE-IN-ONE! 🏆", diff, stars: 3, points: 1000 };
  if (diff <= -3) return { sv: "ALBATROSS! 🦅", en: "ALBATROSS! 🦅", diff, stars: 3, points: 850 };
  if (diff === -2) return { sv: "EAGLE! 🦅", en: "EAGLE! 🦅", diff, stars: 3, points: 700 };
  if (diff === -1) return { sv: "BIRDIE! 🐦", en: "BIRDIE! 🐦", diff, stars: 3, points: 500 };
  if (diff === 0) return { sv: "PAR! ⛳", en: "PAR! ⛳", diff, stars: 2, points: 350 };
  if (diff === 1) return { sv: "BOGEY", en: "BOGEY", diff, stars: 2, points: 220 };
  if (diff === 2) return { sv: "DUBBELBOGEY", en: "DOUBLE BOGEY", diff, stars: 1, points: 150 };
  return { sv: `+${diff} ÖVER PAR`, en: `+${diff} OVER PAR`, diff, stars: 1, points: 100 };
}

export function recordGolfHoleScore(
  session: FantasySession,
  strokes: number,
  par: number,
  bonusPoints = 0,
): GolfScoreInfo {
  const player = getActivePlayer(session);
  if (player.missedHoles) player.missedHoles = player.missedHoles.filter(i => i !== session.currentHole);
  player.joinedOn ??= session.currentHole;
  const info = getGolfScoreName(strokes, par);
  const prev = player.strokesByHole[session.currentHole] ?? 0;
  if (prev === 0 || strokes < prev) {
    player.strokesByHole[session.currentHole] = strokes;
  }
  const totalPts = info.points + Math.max(0, Math.round(bonusPoints));
  player.score += totalPts;
  if (totalPts > player.bestShotPoints) player.bestShotPoints = totalPts;
  const prevStars = player.starsByHole[session.currentHole] ?? 0;
  if (info.stars > prevStars) {
    player.starsByHole[session.currentHole] = info.stars;
    player.totalStars = player.starsByHole.reduce((a, b) => a + b, 0);
  }
  session.holeCleared = true;
  return info;
}

/** Local 18-hole playing handicap. No slope or rating adjustments. */
export function handicapStrokes(hcp: number, index: number): number {
  if (index < 1 || index > 18 || !Number.isInteger(index)) return 0;
  const shots = Math.round(hcp);
  return Math.floor(shots / 18) + Number(index <= shots % 18);
}

export function netStrokes(p: FantasyPlayer): number {
  return p.strokesByHole.reduce((sum, gross, i) =>
    gross > 0 ? sum + gross - (p.received?.[i] ?? 0) : sum, 0);
}

export function getPlayerTotalStrokes(player: FantasyPlayer): number {
  return player.strokesByHole.reduce((a, b) => a + b, 0);
}

export function getPlayerToPar(player: FantasyPlayer, pars: number[]): number {
  let diff = 0;
  for (let i = 0; i < player.strokesByHole.length; i++) {
    const s = player.strokesByHole[i];
    if (s > 0 && pars[i]) diff += s - pars[i];
  }
  return diff;
}

export function recordFantasyShot(
  session: FantasySession,
  result: {
    points: number;
    starsEarned?: number;
    holeCleared?: boolean;
    hitSomething?: boolean;
  },
): {
  player: FantasyPlayer;
  nextPlayer: FantasyPlayer;
  turnChanged: boolean;
} {
  const player = getActivePlayer(session);
  const pts = Math.max(0, Math.round(result.points));
  player.score += pts;
  player.shotsTaken += 1;
  if (pts > player.bestShotPoints) player.bestShotPoints = pts;
  if (result.hitSomething || pts > 0) {
    player.combo += 1;
  } else {
    player.combo = 0;
  }

  const stars = Math.max(0, Math.min(3, Math.round(result.starsEarned ?? 0)));
  const prevStars = player.starsByHole[session.currentHole] ?? 0;
  if (stars > prevStars) {
    player.starsByHole[session.currentHole] = stars;
    player.totalStars = player.starsByHole.reduce((a, b) => a + b, 0);
  }

  session.shotsOnCurrentHole += 1;
  if (result.holeCleared) {
    session.holeCleared = true;
  }

  const prevIdx = session.activePlayerIndex;
  if (session.players.length > 1) {
    session.activePlayerIndex = (session.activePlayerIndex + 1) % session.players.length;
  }
  const nextPlayer = getActivePlayer(session);
  return {
    player,
    nextPlayer,
    turnChanged: prevIdx !== session.activePlayerIndex,
  };
}

export function advanceToNextPlayer(
  session: FantasySession,
  lies?: readonly { holed: boolean }[],
): FantasyPlayer {
  // A replay can have old scores on the card. Only the live lies decide whose turn it is.
  for (let i = 0; i < session.players.length; i++) {
    session.activePlayerIndex = (session.activePlayerIndex + 1) % session.players.length;
    if (!lies?.[session.activePlayerIndex].holed) break;
  }
  return getActivePlayer(session);
}

export function selectFantasyHole(session: FantasySession, holeIndex: number): number {
  const clamped = Math.max(0, Math.min(session.totalHoles - 1, Math.round(holeIndex)));
  session.currentHole = clamped;
  session.holeCleared = false;
  session.roundFinished = false;
  session.shotsOnCurrentHole = 0;
  return clamped;
}

export function advanceFantasyHole(session: FantasySession): { finished: boolean; hole: number } {
  if (session.currentHole + 1 >= session.totalHoles) {
    session.roundFinished = true;
    return { finished: true, hole: session.currentHole };
  }
  session.currentHole += 1;
  session.holeCleared = false;
  session.shotsOnCurrentHole = 0;
  return { finished: false, hole: session.currentHole };
}

export function setFantasyPlayerCount(
  session: FantasySession,
  newCount: number,
): FantasySession {
  const seats = createFantasySession(newCount, session.totalHoles).players;
  if (session.players.length === seats.length) return session;
  const parked = session.inactiveSeats ??= {};
  const completed = seats[0].strokesByHole.map((_, i) => i).filter(i =>
    session.players.every(p => p.strokesByHole[i] > 0 || p.missedHoles?.includes(i)));
  for (const p of session.players.slice(seats.length)) parked[p.id] = p;
  session.players = seats.map((seat, i) => {
    if (session.players[i]) return session.players[i];
    const player = parked[i] ?? seat;
    if (!parked[i]) player.joinedOn = session.currentHole;
    delete parked[i];
    player.missedHoles = completed.filter(h => !player.strokesByHole[h]);
    return player;
  });
  if (session.activePlayerIndex >= seats.length) session.activePlayerIndex = 0;
  return session;
}

export function stablefordPoints(player: FantasyPlayer, pars: number[]): number {
  return player.strokesByHole.reduce((sum, gross, i) => {
    if (!gross) return sum + (player.missedHoles?.includes(i) ? 2 : 0);
    return sum + Math.max(0, 2 + (pars[i] ?? 4) + (player.received?.[i] ?? 0) - gross);
  }, 0);
}

export function getBestStarsForHole(session: FantasySession, holeIndex: number): number {
  let best = 0;
  for (const p of session.players) {
    const s = p.starsByHole[holeIndex] ?? 0;
    if (s > best) best = s;
  }
  return best;
}

export function getFantasyPodium(session: FantasySession, pars?: number[]): PodiumEntry[] {
  const mixed = pars && session.players.some(p => p.missedHoles?.length);
  const handicapped = session.players.some(p => p.hcp);
  const compare = (a: FantasyPlayer, b: FantasyPlayer) => {
    if (session.holesWon) return session.holesWon[b.id] - session.holesWon[a.id];
    if (mixed) return stablefordPoints(b, pars) - stablefordPoints(a, pars);
    if (handicapped) return netStrokes(a) - netStrokes(b);
    if (b.totalStars !== a.totalStars) return b.totalStars - a.totalStars;
    return b.score - a.score;
  };
  const sorted = [...session.players].sort(compare);

  const awards: [string, string][] = [
    ["🏆 Banans Mästare!", "🏆 Course Champion!"],
    ["⭐ Stjärnsamlare!", "⭐ Star Collector!"],
    ["⚡ Superkraft!", "⚡ Super Power!"],
    ["🌈 Modig Äventyrare!", "🌈 Brave Adventurer!"],
  ];

  return sorted.map((player, idx) => {
    const place = mixed || handicapped || session.holesWon ? sorted.findIndex(p => compare(p, player) === 0) : idx;
    return { rank: place + 1, player, awardSv: awards[place][0], awardEn: awards[place][1] };
  });
}

