/**
 * A whole golf course seen from above, as mapped in OpenStreetMap: every hole where it lies in
 * relation to the others. Metres, north up, origin at the top-left corner.
 */
export type RealCourseMap = {
  id: string;
  /** The real course the layout comes from. */
  real: string;
  placeEn: string;
  placeSv: string;
  osm: string;
  width: number;
  height: number;
  /** Line of play, tee first. */
  holes: { n: number; par: number; len: number; line: number[][] }[];
  fairways: number[][][];
  greens: number[][][];
  tees: number[][][];
  water: number[][][];
  /** x, y, radius */
  bunkers: number[][];
  coast: number[][][];
};
