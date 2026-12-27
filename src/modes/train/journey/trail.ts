// A trail of stations, written down once and walked one swing at a time. Trädgårdsäventyret is one such trail
// (journey/story.ts); any other walk along a road of stations, such as a forest walk on horseback, can lay out its
// own stations with the same few helpers: where each station is, which stretch of the trail it belongs to, how far
// along one has come, and where one left off.

/** One station on a trail. `kind` says what happens there; `i` of `of`: this is ball `i` of the ones it takes. */
export type Station<K extends string = string> = {
  n: number;
  /** Which stretch (land, wood, chapter) the station belongs to. */
  land: number;
  kind: K;
  i: number;
  of: number;
};

/** What a stretch asks for, in order: a kind of station and how many balls it takes. */
export type StretchPlan<K extends string = string> = readonly (readonly [K, number])[];

/**
 * Lays out a trail: every stretch in turn, each with its stations and then, if given, its end (a boss, a gate).
 * `finale` is the one last station after the last stretch.
 */
export function layTrail<K extends string, E extends string = never, F extends string = never>(
  stretches: readonly { stations: StretchPlan<K> }[],
  end?: { kind: E; balls: number },
  finale?: F,
): Station<K | E | F>[] {
  const out: Station<K | E | F>[] = [];
  const put = (land: number, kind: K | E | F, of: number) => {
    for (let i = 0; i < of; i++) out.push({ n: out.length, land, kind, i, of });
  };
  stretches.forEach((s, land) => {
    for (const [kind, of] of s.stations) put(land, kind, of);
    if (end) put(land, end.kind, end.balls);
  });
  if (finale !== undefined) put(Math.max(0, stretches.length - 1), finale, 1);
  return out;
}

/** The first station of a stretch. */
export const firstStationOf = (stations: readonly Station[], land: number): number => stations.findIndex((s) => s.land === land);

/** How far along the trail a station is, 0 at the start and 1 at the end. */
export const trailProgress = (n: number, stations: readonly Station[]): number => (stations.length ? Math.min(1, Math.max(0, (n + 0.5) / stations.length)) : 0);

/** True when this station is the first of its stretch. */
export const entersStretch = (stations: readonly Station[], n: number): boolean => n === 0 || stations[n - 1]?.land !== stations[n]?.land;

/** A whole number inside its bounds, or the least when it is not a number at all. */
export const whole = (v: unknown, least: number, most: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(least, Math.min(most, Math.round(v))) : least);

/** Reads what was saved under `key`, or null. */
export function readSaved<T>(key: string): Partial<T> | null {
  try {
    if (typeof window === "undefined") return null;
    return JSON.parse(window.localStorage?.getItem(key) ?? "null") as Partial<T> | null;
  } catch {
    return null;
  }
}

/** Remembers something under `key`; if storage is refused the walk goes on, only the place is forgotten. */
export function writeSaved(key: string, value: unknown): void {
  try {
    if (typeof window !== "undefined") window.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // storage refused
  }
}
