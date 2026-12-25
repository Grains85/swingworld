import type { RealCourseMap } from "../modes/fantasy/course/realCourses/maps/types";
import { COURSE_MAP_AUTUMN_RIDGE } from "../modes/fantasy/course/realCourses/maps/autumn-ridge";
import { COURSE_MAP_CANDY_LAND } from "../modes/fantasy/course/realCourses/maps/candy-land";
import { COURSE_MAP_DINO_SAFARI } from "../modes/fantasy/course/realCourses/maps/dino-safari";
import { COURSE_MAP_GALEKIN_MINECRAFT } from "../modes/fantasy/course/realCourses/maps/galekin-minecraft";
import { COURSE_MAP_HORSE_GOLF } from "../modes/fantasy/course/realCourses/maps/horse-golf";
import { COURSE_MAP_MAGIC_GOLF } from "../modes/fantasy/course/realCourses/maps/magic-golf";
import { COURSE_MAP_MINECRAFT_GOLF } from "../modes/fantasy/course/realCourses/maps/minecraft-golf";
import { COURSE_MAP_PEBBLE_BEACH } from "../modes/fantasy/course/realCourses/maps/pebble-beach";
import { COURSE_MAP_PIRATE_ISLAND } from "../modes/fantasy/course/realCourses/maps/pirate-island";
import { COURSE_MAP_PVZ_GOLF } from "../modes/fantasy/course/realCourses/maps/pvz-golf";
import { COURSE_MAP_GIANT_GARDEN } from "../modes/fantasy/course/realCourses/maps/giant-garden";
import { COURSE_MAP_ROBOT_GOLF } from "../modes/fantasy/course/realCourses/maps/robot-golf";
import { COURSE_MAP_SPACE_HOP } from "../modes/fantasy/course/realCourses/maps/space-hop";
import { COURSE_MAP_ST_ANDREWS } from "../modes/fantasy/course/realCourses/maps/st-andrews";

// ============================================================================
// The whole course on one map: every hole where it really lies in relation to
// the others — the routing out and back, which holes share a pond, which run
// along the sea. Drawn from the real course the layout was taken from
// (OpenStreetMap), so no two courses look alike.
// ============================================================================

const MAPS: Record<string, RealCourseMap> = {
  "autumn-ridge": COURSE_MAP_AUTUMN_RIDGE,
  "candy-land": COURSE_MAP_CANDY_LAND,
  "dino-safari": COURSE_MAP_DINO_SAFARI,
  "galekin-minecraft": COURSE_MAP_GALEKIN_MINECRAFT,
  "horse-golf": COURSE_MAP_HORSE_GOLF,
  "magic-golf": COURSE_MAP_MAGIC_GOLF,
  "minecraft-golf": COURSE_MAP_MINECRAFT_GOLF,
  "pebble-beach": COURSE_MAP_PEBBLE_BEACH,
  "pirate-island": COURSE_MAP_PIRATE_ISLAND,
  "pvz-golf": COURSE_MAP_PVZ_GOLF,
  "giant-garden": COURSE_MAP_GIANT_GARDEN,
  "robot-golf": COURSE_MAP_ROBOT_GOLF,
  "space-hop": COURSE_MAP_SPACE_HOP,
  "st-andrews": COURSE_MAP_ST_ANDREWS,
};

export function getCourseMap(id: string): RealCourseMap | null {
  return MAPS[id] ?? null;
}

/** The real course a layout comes from, for captions: "Efter Bro Hof Slott Golf Club, Upplands-Bro, Sverige". */
export function courseOriginLabel(id: string, sv: boolean): string | null {
  const m = MAPS[id];
  if (!m) return null;
  return sv ? `Layout efter ${m.real}, ${m.placeSv}` : `Layout after ${m.real}, ${m.placeEn}`;
}

const pts = (poly: number[][]) => poly.map((p) => p[0] + "," + p[1]).join(" ");

/**
 * The course map as an SVG. Holes carry data-gsp-hole-tile so a click picks the start hole.
 * `lengths`: the holes from the tee they are played from (otherwise as mapped). A course much wider than it is tall is turned a quarter so it fills the panel (north arrow shown).
 */
export function renderCourseMapSvg(id: string, sv: boolean, startHole: number, signature: number, lengths?: readonly number[]): string {
  const m = MAPS[id];
  if (!m) return "";
  const turn = m.width > m.height * 1.35;
  const W = turn ? m.height : m.width;
  const H = turn ? m.width : m.height;
  // labels and strokes are sized in metres so they read the same on a compact and on a sprawling course
  const unit = Math.max(W, H) / 100;
  const out: string[] = [];
  for (const c of m.coast) out.push(`<polyline points="${pts(c)}" fill="none" stroke="#3b82c4" stroke-width="${unit * 2.2}" stroke-linejoin="round" stroke-linecap="round" opacity="0.85"/>`);
  for (const w of m.water) out.push(`<polygon points="${pts(w)}" fill="#3b82c4" stroke="#7fb6e6" stroke-width="${unit * 0.25}"/>`);
  // where a hole has no mapped fairway the line of play is drawn as one
  const fairwayNear = (line: number[][]) => {
    const mid = line[Math.floor(line.length / 2)];
    return m.fairways.some((f) => f.some((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]) < 45));
  };
  for (const h of m.holes) {
    if (!fairwayNear(h.line)) {
      const start = h.par === 3 ? h.line.length - 1 : 0;
      const seg = h.par === 3 ? h.line.slice(start) : h.line;
      if (seg.length >= 2) out.push(`<polyline points="${pts(seg)}" fill="none" stroke="#3f8f45" stroke-width="${Math.min(34, unit * 3.2)}" stroke-linejoin="round" stroke-linecap="round"/>`);
    }
  }
  for (const f of m.fairways) out.push(`<polygon points="${pts(f)}" fill="#3f8f45"/>`);
  for (const t of m.tees) out.push(`<polygon points="${pts(t)}" fill="#5aa75a"/>`);
  for (const g of m.greens) out.push(`<polygon points="${pts(g)}" fill="#8fe07a" stroke="#d7ffc9" stroke-width="${unit * 0.2}"/>`);
  for (const [x, y, r] of m.bunkers) out.push(`<circle cx="${x}" cy="${y}" r="${Math.max(r, unit * 0.55)}" fill="#f2e3b3"/>`);
  for (const h of m.holes) {
    const end = h.line[h.line.length - 1];
    const tee = h.line[0];
    const cls = "gsp-map-hole" + (h.n === startHole ? " is-start" : "") + (h.n === signature ? " signature" : "");
    const len = lengths?.[h.n - 1] ?? h.len;
    const title = sv ? `Hål ${h.n}: par ${h.par}, ${len} m — klicka för att starta här` : `Hole ${h.n}: par ${h.par}, ${len} m — click to start here`;
    // number placed just behind the tee, away from the fairway
    const next = h.line[1] ?? end;
    const dl = Math.hypot(next[0] - tee[0], next[1] - tee[1]) || 1;
    const lx = tee[0] - ((next[0] - tee[0]) / dl) * unit * 2.4;
    const ly = tee[1] - ((next[1] - tee[1]) / dl) * unit * 2.4;
    out.push(
      `<g class="${cls}" data-gsp-hole-tile="${h.n}"><title>${title}</title>` +
        `<polyline class="gsp-map-hit" points="${pts(h.line)}" fill="none" stroke="transparent" stroke-width="${unit * 5}" stroke-linecap="round"/>` +
        `<polyline class="gsp-map-line" points="${pts(h.line)}" fill="none" stroke-width="${unit * 0.42}" stroke-dasharray="${unit * 1.1} ${unit * 0.9}" stroke-linecap="round"/>` +
        `<circle class="gsp-map-pin" cx="${end[0]}" cy="${end[1]}" r="${unit * 0.7}"/>` +
        `<g transform="translate(${lx.toFixed(1)} ${ly.toFixed(1)})${turn ? " rotate(90)" : ""}"><circle class="gsp-map-badge" r="${unit * 1.9}"/>` +
        `<text class="gsp-map-no" text-anchor="middle" dominant-baseline="central" font-size="${unit * 2.3}">${h.n}</text></g></g>`,
    );
  }
  const body = turn ? `<g transform="translate(0 ${m.width}) rotate(-90)">${out.join("")}</g>` : out.join("");
  // north arrow: up on an unturned map, pointing left once the map is turned a quarter anticlockwise
  const ax = W - unit * 5, ay = unit * 6;
  const north =
    `<g transform="translate(${ax} ${ay})${turn ? " rotate(-90)" : ""}" class="gsp-map-north">` +
    `<path d="M0 ${-unit * 3.4} L${unit * 1.5} ${unit * 1.6} L0 ${unit * 0.5} L${-unit * 1.5} ${unit * 1.6} Z"/>` +
    `</g><text x="${ax}" y="${ay + unit * 5.2}" text-anchor="middle" class="gsp-map-northlbl" font-size="${unit * 2.6}">N</text>`;
  return `<svg class="gsp-course-map" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${sv ? "Bankarta" : "Course map"}">${body}${north}</svg>`;
}
