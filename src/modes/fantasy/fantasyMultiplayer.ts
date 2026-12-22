import { L } from "../../i18n/index";

export type FantasyPlayer = {
  id: number;
  name: string;
  avatar: string;
  color: string;
  score: number;
  starsByHole: number[];
  totalStars: number;
  shotsTaken: number;
  bestShotPoints: number;
  combo: number;
};

export type FantasySession = {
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

const DEFAULT_AVATARS = ["🦄", "🦖", "🏴‍☠️", "🚀"];
const DEFAULT_COLORS = ["#f472b6", "#4ade80", "#38bdf8", "#facc15"];

export function createFantasySession(
  playerCount = 1,
  totalHoles = 9,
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

export function advanceToNextPlayer(session: FantasySession): FantasyPlayer {
  if (session.players.length > 1) {
    session.activePlayerIndex = (session.activePlayerIndex + 1) % session.players.length;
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
  const names = session.players.map((p) => p.name);
  return createFantasySession(newCount, session.totalHoles, names);
}

export function getBestStarsForHole(session: FantasySession, holeIndex: number): number {
  let best = 0;
  for (const p of session.players) {
    const s = p.starsByHole[holeIndex] ?? 0;
    if (s > best) best = s;
  }
  return best;
}

export function getFantasyPodium(session: FantasySession): PodiumEntry[] {
  const sorted = [...session.players].sort((a, b) => {
    if (b.totalStars !== a.totalStars) return b.totalStars - a.totalStars;
    return b.score - a.score;
  });

  const awards: [string, string][] = [
    ["🏆 Fantasi-Mästare!", "🏆 Fantasy Champion!"],
    ["⭐ Stjärnsamlare!", "⭐ Star Collector!"],
    ["⚡ Superkraft!", "⚡ Super Power!"],
    ["🌈 Modig Äventyrare!", "🌈 Brave Adventurer!"],
  ];

  return sorted.map((player, idx) => ({
    rank: idx + 1,
    player,
    awardSv: awards[idx % awards.length][0],
    awardEn: awards[idx % awards.length][1],
  }));
}
