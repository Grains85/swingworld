// Trädgårdsäventyret: the road itself, as numbers. Where it runs, how high the ground lies beside it, which land a
// place belongs to and where the streams are. Everything that is built, planted or played stands on this.
import { firstStopOf, LANDS, STOPS } from "./story";

/** Metres of road between two stops, and from a stop to what is played at there. */
export const LEG = 17;
export const AHEAD = 23;
export const ROAD_END = -(STOPS.length * LEG + 60);
export const ROAD_START = 60;

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const stopZ = (n: number): number => -n * LEG;
export const deedZ = (n: number): number => -n * LEG - AHEAD;

export function roadX(z: number): number {
  return 20 * Math.sin(z / 112) + 11 * Math.sin(z / 63 + 1.3) - 10.6;
}

/** Which land a place belongs to, as a number that glides over from one to the next. */
export function landAt(z: number): number {
  let l = 0;
  for (let i = 1; i < LANDS.length; i++) {
    const border = BORDERS[i];
    l += smooth(border + 9, border - 9, z);
  }
  return l;
}
export const BORDERS = LANDS.map((_, i) => stopZ(firstStopOf(i)) - 8);

/** Streams that cross the road, one under every bridge. */
export const STREAMS: readonly number[] = STOPS.filter((s) => s.kind === "bridge").map((s) => deedZ(s.n));

/** Where a climb starts and ends, counted in lands: 3 is where land 3 begins, 4.4 is four tenths of the way through land 4. */
const along = (land: number) => {
  const i = Math.floor(land);
  const a = BORDERS[i] ?? ROAD_END;
  const b = BORDERS[i + 1] ?? ROAD_END;
  return a + (land - i) * (b - a);
};

/** The road's own height, over bridges and all. */
export function roadY(z: number): number {
  // (the climbs are measured along the road, so that they are as gentle as they are long, and follow the lands however long they are)
  const ramp = (from: number, to: number) => smooth(along(from), along(to), z);
  const climb = 11 * ramp(3, 4.4) - 9 * ramp(4.6, 5.8) + 4 * ramp(6.2, 7.2);
  return 2.6 * Math.sin(z / 74) + 1.0 * Math.sin(z / 37 + 2) + climb;
}

const BEACH = LANDS.findIndex((l) => l.id === "beach");
/** How much of a beach it is here, 0-1. */
export function shore(z: number): number {
  // (the coast begins well inside the land, so that there is a slope down to it and no cliff)
  const from = BORDERS[BEACH];
  const to = BORDERS[BEACH + 1] ?? ROAD_END;
  return smooth(from + 6, from - 52, z) * smooth(to - 6, to + 62, z);
}
/** The level of the sea off the beach. */
export const SEA_Y = (() => {
  let low = Infinity;
  for (let z = BORDERS[BEACH]; z > (BORDERS[BEACH + 1] ?? ROAD_END); z -= 4) low = Math.min(low, roadY(z));
  return low - 1.3;
})();

export function groundY(x: number, z: number): number {
  const d = Math.abs(x - roadX(z));
  const bumps = Math.sin(x * 0.09 + z * 0.05) * Math.cos(z * 0.075 - x * 0.03);
  const hills = d > 15 ? ((d - 15) / 95) ** 1.35 * (26 + 12 * Math.sin(z / 58 + x / 90)) : 0;
  // (along the beach the land falls away to the sea on one side instead of rising)
  const sea = x > roadX(z) ? shore(z) : 0;
  let y = roadY(z) + hills * (1 - sea) + bumps * 1.1 * smooth(7, 20, d) * (1 - sea * 0.7);
  if (sea > 0) y += (SEA_Y - 5 - y) * smooth(13, 46, d) * sea;
  for (const s of STREAMS) y -= 3.4 * (1 - smooth(2.6, 5.4, Math.abs(z - s + (x - roadX(s)) * 0.12))) * (1 - smooth(60, 110, d));
  return y;
}

/** Whether the sea can be seen from here. */
export const inBeach = (z: number): boolean => z < BORDERS[BEACH] + 150 && z > (BORDERS[BEACH + 1] ?? ROAD_END) - 30;
