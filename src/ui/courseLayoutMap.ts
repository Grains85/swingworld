import { SKY_HOLES, islandsFor } from "../modes/fantasy/course/skyIslands";
import { CourseField } from "../modes/fantasy/course/courseTerrain";
import type { CourseThemeId, GolfHoleSpec } from "../modes/fantasy/course/courseTypes";
import { AUTUMN_RIDGE_HOLES } from "../modes/fantasy/AutumnRidgeMode";
import { CANDY_LAND_HOLES } from "../modes/fantasy/CandyLandMode";
import { DINO_SAFARI_HOLES } from "../modes/fantasy/DinoSafariMode";
import { BLOCK_KINGDOM_HOLES } from "../modes/fantasy/BlockKingdomMode";
import { HORSE_GOLF_HOLES } from "../modes/fantasy/HorseGolfMode";
import { MAGIC_GOLF_HOLES } from "../modes/fantasy/MagicGolfMode";
import { BLOCK_VALLEY_HOLES } from "../modes/fantasy/BlockValleyMode";
import { PIRATE_ISLAND_HOLES } from "../modes/fantasy/PirateIslandMode";
import { ZOMBIE_GARDEN_HOLES } from "../modes/fantasy/ZombieGardenMode";
import { GIANT_GARDEN_HOLES } from "../modes/fantasy/GiantGardenMode";
import { ROBOT_GOLF_HOLES } from "../modes/fantasy/RobotGolfMode";
import { SPACE_HOP_HOLES } from "../modes/fantasy/SpaceHopMode";
import { CLIFF_COAST_HOLES } from "../modes/fantasy/course/realCourses/cliffCoast";
import { OLD_HEATH_HOLES } from "../modes/fantasy/course/realCourses/oldHeath";
import { courseOriginLabel, renderCourseMapSvg } from "./courseMapView";
import { designLandform } from "../modes/fantasy/course/courseLandform";
import { TEE_IDS, TEE_INFO, teeSpot, type TeeChoice, type TeeId } from "../modes/fantasy/course/courseTees";
import { getRoundSetup, resolveTee } from "../modes/fantasy/course/roundSetup";
import { ASSIST_LEVELS, type AssistLevel } from "../modes/fantasy/course/ballDynamics";

// ============================================================================
// Course layout for the Select Course screen: every hole of a course drawn to
// one common scale from the same data the game plays on (centre line, fairway
// width, green, bunkers, water, sea side), so the character of a course - tight
// or open, straight or dog-legged, wet or dry, long or short - can be read at a
// glance before it is chosen. Also the facts shown next to it.
// ============================================================================

const COURSE_HOLES: Record<string, GolfHoleSpec[]> = {
  "autumn-ridge": AUTUMN_RIDGE_HOLES,
  "cliff-coast": CLIFF_COAST_HOLES,
  "old-heath": OLD_HEATH_HOLES,
  "block-kingdom": BLOCK_KINGDOM_HOLES,
  "wind-gate": SKY_HOLES,
  "magic-golf": MAGIC_GOLF_HOLES,
  "dino-safari": DINO_SAFARI_HOLES,
  "pirate-island": PIRATE_ISLAND_HOLES,
  "block-valley": BLOCK_VALLEY_HOLES,
  "zombie-garden": ZOMBIE_GARDEN_HOLES,
  "giant-garden": GIANT_GARDEN_HOLES,
  "horse-golf": HORSE_GOLF_HOLES,
  "robot-golf": ROBOT_GOLF_HOLES,
  "space-hop": SPACE_HOP_HOLES,
  "candy-land": CANDY_LAND_HOLES,
};

export type HoleLayout = {
  number: number;
  par: number;
  /** from the back tee */
  lengthM: number;
  /** from each of the tees */
  tees: Record<TeeId, number>;
  /** from the tee each level plays when the tee is left to the level */
  byLevel: Record<AssistLevel, number>;
  bunkers: number;
  /** water in play: a pond, burn or lake at the hole, or the sea along it */
  water: boolean;
  sea: boolean;
  /** green minus tee (m): negative plays downhill */
  elevM: number;
  /** how far the hole bends away from the straight line tee - green (m) */
  doglegM: number;
  /** drawing in metres, tee at (0, 0), green straight "up" (negative y) */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  body: (scale: number) => string;
};

export type CourseLayout = {
  id: string;
  holes: HoleLayout[];
  par: number;
  totalM: number;
  bunkers: number;
  waterHoles: number;
  seaHoles: number;
  doglegs: number;
  biggestDropM: number;
  biggestClimbM: number;
  longest: number;
  shortest: number;
  /** the hole that shows the course at its best (water, sea, height, sand) */
  signature: number;
};

const cache = new Map<string, CourseLayout>();

function ellipse(cx: number, cz: number, rx: number, rz: number, rot: number): [number, number][] {
  const pts: [number, number][] = [];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const lz = Math.sin(a) * rz;
    pts.push([cx + lx * c - lz * s, cz + lx * s + lz * c]);
  }
  return pts;
}

function buildHole(id: string, hole: GolfHoleSpec): HoleLayout {
  // the fall or climb from tee to green is that of the land the hole is laid over (a Block World has its own)
  const land = hole.skyIslands || id === "block-valley" || id === "block-kingdom" ? null : designLandform(hole, id as CourseThemeId);
  const field = new CourseField(hole, hole.skyIslands ? "magic-golf" : id as CourseThemeId);
  const [tx, tz] = hole.teePos;
  const [gx, gz] = hole.greenPos;
  // turn the hole so the green lies straight up from the tee
  const ang = Math.atan2(gx - tx, -(gz - tz));
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const turn = (x: number, z: number): [number, number] => {
    const dx = x - tx;
    const dz = z - tz;
    return [dx * ca + dz * sa, -dx * sa + dz * ca];
  };
  const line = field.samples.map((p) => turn(p.x, p.z));
  // (the field's own hole: its corridor is the wide one, and what stood beside the fairway has moved out with it)
  const shaped = field.hole;
  const halfFw = shaped.fairwayWidth * 0.5;
  // the fairway as it is mown: for every stretch of the line that is fairway, its two edges
  const fairways: [number, number][][] = [];
  if (hole.skyIslands) {
    for (const [x,z,rx,rz] of islandsFor(hole.holeNumber)) {
      fairways.push(ellipse(x,z,rx*.78,rz*.78,0).map(([u,v]) => turn(u,v)));
    }
  } else {
    let left: [number, number][] = [];
    let right: [number, number][] = [];
    const close = () => {
      if (left.length >= 2) fairways.push([...left, ...right.reverse()]);
      left = [];
      right = [];
    };
    const fine: { x: number; z: number; tx: number; tz: number }[] = [];
    for (let i = 0; i < field.samples.length - 1; i++) {
      const a = field.samples[i];
      const b = field.samples[i + 1];
      for (let k = 0; k < 3; k++) fine.push({ x: a.x + ((b.x - a.x) * k) / 3, z: a.z + ((b.z - a.z) * k) / 3, tx: a.tx, tz: a.tz });
    }
    for (const p of fine) {
      if (field.fairwaySd(p.x, p.z) > 0) {
        close();
        continue;
      }
      const reach = (sgn: number): [number, number] => {
        let d = 0;
        while (d < halfFw + 4 && field.fairwaySd(p.x - p.tz * sgn * (d + 1.5), p.z + p.tx * sgn * (d + 1.5)) <= 0) d += 1.5;
        return turn(p.x - p.tz * sgn * d, p.z + p.tx * sgn * d);
      };
      left.push(reach(-1));
      right.push(reach(1));
    }
    close();
  }
  let minX = -halfFw;
  let maxX = halfFw;
  let minY = 0;
  let maxY = 0;
  let dogleg = 0;
  for (const [x, y] of line) {
    minX = Math.min(minX, x - halfFw);
    maxX = Math.max(maxX, x + halfFw);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    dogleg = Math.max(dogleg, Math.abs(x));
  }
  minY -= shaped.greenRadius + 4;
  maxY += 6;
  if (hole.skyIslands) for (const poly of fairways) for (const [x,y] of poly) {
    minX = Math.min(minX,x-8);
    maxX = Math.max(maxX,x+8);
    minY = Math.min(minY,y-8);
    maxY = Math.max(maxY,y+8);
  }
  // hazards that belong to this hole: within reach of its line of play
  const nearLine = (x: number, z: number, reach: number): boolean => field.closestOnCenterline(x, z).dist < reach;
  const bunkers = shaped.bunkers.filter((b) => nearLine(b.x, b.z, halfFw + 28)).map((b) => ellipse(b.x, b.z, b.rx, b.rz, b.rot ?? 0).map(([x, z]) => turn(x, z)));
  const waters = shaped.waterHazards.filter((w) => nearLine(w.x, w.z, halfFw + Math.max(w.rx, w.rz) + 12)).map((w) => ellipse(w.x, w.z, w.rx, w.rz, w.rot ?? 0).map(([x, z]) => turn(x, z)));
  for (const poly of [...bunkers, ...waters]) {
    for (const [x] of poly) {
      minX = Math.min(minX, Math.max(x, -halfFw - 34));
      maxX = Math.max(maxX, Math.min(x, halfFw + 34));
    }
  }
  const terrain = field.layout.terrain;
  const seaSide = terrain === "coastal-right" ? 1 : terrain === "coastal-left" ? -1 : 0;
  const island = Boolean(hole.coastal) && seaSide === 0;
  // the sea: a band beyond the rough on the sea side (both sides of an island hole)
  const seaLine = (side: number): [number, number][] =>
    field.samples.map((p) => turn(p.x + -p.tz * side * (halfFw + 24 + 30), p.z + p.tx * side * (halfFw + 24 + 30)));
  const seas = seaSide !== 0 ? [seaLine(seaSide)] : island ? [seaLine(1), seaLine(-1)] : [];
  if (seaSide > 0 || island) maxX = Math.max(maxX, halfFw + 30);
  if (seaSide < 0 || island) minX = Math.min(minX, -halfFw - 30);
  const green = turn(field.pinPos[0], field.pinPos[1]);
  const greenC = turn(gx, gz);

  const body = (k: number): string => {
    const P = (pts: [number, number][]): string => pts.map(([x, y]) => `${(x * k).toFixed(1)},${(y * k).toFixed(1)}`).join(" ");
    const fw = Math.max(2.4, shaped.fairwayWidth * k);
    const out: string[] = [];
    for (const s of seas) out.push(`<polyline points="${P(s)}" fill="none" stroke="#2f7fc4" stroke-width="${(60 * k).toFixed(1)}" stroke-linecap="butt" opacity="0.9"/>`);
    // rough corridor, then the mown fairway from the tee box to the apron
    if (!hole.skyIslands) out.push(`<polyline points="${P(line)}" fill="none" stroke="#1f5a34" stroke-width="${(fw + 34 * k).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>`);
    for (const w of waters) out.push(`<polygon points="${P(w)}" fill="#3b9be0"/>`);
    if (fairways.length) {
      // the first cut round the fairway, then the fairway itself in its own shape
      for (const f of fairways) out.push(`<polygon points="${P(f)}" fill="#3d8a47" stroke="#3d8a47" stroke-width="${(16 * k).toFixed(1)}" stroke-linejoin="round"/>`);
      for (const f of fairways) out.push(`<polygon points="${P(f)}" fill="#5dbf60"/>`);
    } else {
      out.push(`<polyline points="${P(line.slice(Math.floor(line.length * 0.07)))}" fill="none" stroke="#58b85c" stroke-width="${fw.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
    out.push(`<circle cx="${(greenC[0] * k).toFixed(1)}" cy="${(greenC[1] * k).toFixed(1)}" r="${Math.max(2.6, shaped.greenRadius * k).toFixed(1)}" fill="#a6ee9a"/>`);
    for (const b of bunkers) out.push(`<polygon points="${P(b)}" fill="#f3e3b3" stroke="#bfa56a" stroke-width="0.3"/>`);
    out.push(`<rect x="-1.6" y="-1" width="3.2" height="2" rx="0.5" fill="#ffffff"/>`);
    out.push(`<circle cx="${(green[0] * k).toFixed(1)}" cy="${(green[1] * k).toFixed(1)}" r="1.1" fill="#ef4444"/>`);
    return out.join("");
  };
  return {
    number: hole.holeNumber,
    par: hole.par,
    lengthM: Math.round(hole.distanceM),
    tees: Object.fromEntries(TEE_IDS.map((t) => [t, teeSpot(field, t).lengthM])) as Record<TeeId, number>,
    byLevel: Object.fromEntries(ASSIST_LEVELS.map((lv) => [lv, resolveTee(field, "auto", lv).spot.lengthM])) as Record<AssistLevel, number>,
    bunkers: hole.bunkers.length,
    water: hole.waterHazards.length > 0 || seaSide !== 0 || island,
    sea: seaSide !== 0 || island,
    elevM: land ? Math.round(land.greenY - land.teeY) : Math.round(hole.greenElevation - hole.teeElevation),
    doglegM: Math.round(dogleg),
    minX,
    maxX,
    minY,
    maxY,
    body,
  };
}

const building = new Map<string, HoleLayout[]>();

export function layoutPending(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(COURSE_HOLES, id) && !cache.has(id);
}

// One hole per idle turn. Round settings can finish an incomplete course synchronously.
export function warmCourseHole(preferred?: string): string | null {
  const id = preferred && layoutPending(preferred) ? preferred : Object.keys(COURSE_HOLES).find(layoutPending);
  if (!id) return null;
  const holes = building.get(id) ?? [];
  const specs = COURSE_HOLES[id];
  holes.push(buildHole(id, specs[holes.length]));
  building.set(id, holes);
  if (holes.length === specs.length) getCourseLayout(id);
  return id;
}

export function getCourseLayout(id: string): CourseLayout | null {
  const cached = cache.get(id);
  if (cached) return cached;
  const specs = COURSE_HOLES[id];
  if (!specs) return null;
  const holes = building.get(id) ?? [];
  while (holes.length < specs.length) holes.push(buildHole(id, specs[holes.length]));
  building.delete(id);
  let signature = holes[0]?.number ?? 1;
  let best = -1;
  for (const h of holes) {
    const score = (h.sea ? 3 : 0) + (h.water ? 2 : 0) + Math.abs(h.elevM) / 3 + h.bunkers * 0.25 + Math.min(2, h.doglegM / 20) + (h.par === 3 ? 0.6 : 0);
    if (score > best) {
      best = score;
      signature = h.number;
    }
  }
  const layout: CourseLayout = {
    id,
    holes,
    par: holes.reduce((s, h) => s + h.par, 0),
    totalM: holes.reduce((s, h) => s + h.lengthM, 0),
    bunkers: holes.reduce((s, h) => s + h.bunkers, 0),
    waterHoles: holes.filter((h) => h.water).length,
    seaHoles: holes.filter((h) => h.sea).length,
    doglegs: holes.filter((h) => h.doglegM >= 18).length,
    biggestDropM: Math.max(0, ...holes.map((h) => -h.elevM)),
    biggestClimbM: Math.max(0, ...holes.map((h) => h.elevM)),
    longest: holes.reduce((a, h) => (h.lengthM > a.lengthM ? h : a), holes[0]).number,
    shortest: holes.reduce((a, h) => (h.lengthM < a.lengthM ? h : a), holes[0]).number,
    signature,
  };
  cache.set(id, layout);
  return layout;
}

const TILE_W = 52;
const TILE_H = 92;

/** One hole as an SVG tile; `scale` is shared by all holes of the course (px per metre). */
function tileSvg(h: HoleLayout, scale: number): string {
  const w = (h.maxX - h.minX) * scale;
  // centred sideways, standing on the bottom edge
  const ox = TILE_W / 2 - (h.minX * scale + w / 2);
  const oy = TILE_H - 5 - h.maxY * scale;
  return `<svg viewBox="0 0 ${TILE_W} ${TILE_H}" width="${TILE_W}" height="${TILE_H}" aria-hidden="true"><g transform="translate(${ox.toFixed(1)} ${oy.toFixed(1)})">${h.body(scale)}</g></svg>`;
}

function thousands(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

/** The whole course from a tee (m), for a player of `level` when the tee is left to the level. */
export function courseTeeTotal(id: string, tee: TeeChoice, level: AssistLevel = 1): number | null {
  const c = getCourseLayout(id);
  return c ? c.holes.reduce((s, h) => s + (tee === "auto" ? h.byLevel[level] : h.tees[tee]), 0) : null;
}

/** "6 437 m" */
export function metresLabel(m: number): string {
  return `${thousands(m)} m`;
}

/** The tee set for everyone; the back tee where it is left to each player's level. */
function shownTee(): TeeId {
  const t = getRoundSetup().tee;
  return t === "auto" ? "white" : t;
}

/** White follows the design distances exactly. Other tees need terrain sampling. */
export function menuLengthLabel(id: string, sv: boolean): string | null {
  if (!layoutPending(id)) return courseLengthLabel(id, sv);
  const tee = shownTee();
  const holes = COURSE_HOLES[id];
  const par = holes.reduce((sum, h) => sum + h.par, 0);
  const summary = `${holes.length} ${sv ? "HÅL" : "HOLES"} · PAR ${par}`;
  if (tee !== "white") {
    const name = (sv ? TEE_INFO[tee].sv : TEE_INFO[tee].en).toUpperCase();
    return `${summary} · ${name} · ${sv ? "Laddar längd …" : "Loading length …"}`;
  }
  const total = thousands(holes.reduce((sum, h) => sum + Math.round(h.distanceM), 0));
  return `${summary} · ${total} M`;
}

/** "18 HÅL · PAR 72 · 6 437 M" from the course's own holes, from the tee set for everyone. */
export function courseLengthLabel(id: string, sv: boolean): string | null {
  const c = getCourseLayout(id);
  if (!c) return null;
  const tee = shownTee();
  const from = tee === "white" ? "" : ` (${(sv ? TEE_INFO[tee].sv : TEE_INFO[tee].en).toUpperCase()})`;
  const total = thousands(courseTeeTotal(id, tee) ?? c.totalM);
  return (sv ? `${c.holes.length} HÅL · PAR ${c.par} · ${total} M` : `${c.holes.length} HOLES · PAR ${c.par} · ${total} M`) + from;
}

/**
 * Stroke index (1 = hardest hole) the way a club sets it: the holes are ranked by how hard they play
 * — length for their par, sand, water, a climb, a bend — and the odd indexes go to the first nine,
 * the even ones to the second, so the strokes a player is given are spread over the round.
 */
export function strokeIndexes(holes: HoleLayout[]): number[] {
  const typical: Record<number, number> = { 3: 165, 4: 370, 5: 500 };
  const hardness = (h: HoleLayout) =>
    h.lengthM / (typical[h.par] ?? 370) + h.bunkers * 0.018 + (h.water ? 0.07 : 0) + (h.sea ? 0.04 : 0) + Math.max(0, h.elevM) * 0.006 + Math.min(40, h.doglegM) * 0.0015 + (h.par === 4 ? 0.05 : 0);
  const out = new Array<number>(holes.length).fill(0);
  const half = Math.ceil(holes.length / 2);
  const rank = (from: number, to: number, first: number) => {
    const ids = holes.map((_, i) => i).slice(from, to).sort((a, b) => hardness(holes[b]) - hardness(holes[a]) || a - b);
    ids.forEach((holeIdx, k) => (out[holeIdx] = first + k * 2));
  };
  rank(0, half, 1);
  rank(half, holes.length, 2);
  return out;
}

/** Scorecard for the details panel: hole, par, metres from every tee and index, with out / in / total. */
export function renderScorecardHtml(id: string, sv: boolean, startHole: number): string {
  const c = getCourseLayout(id);
  if (!c) return "";
  const idx = strokeIndexes(c.holes);
  const shown = shownTee();
  const half = Math.ceil(c.holes.length / 2);
  const block = (from: number, to: number, sumLabel: string, withTotal: boolean) => {
    const hs = c.holes.slice(from, to);
    const sum = (f: (h: HoleLayout) => number) => hs.reduce((a, h) => a + f(h), 0);
    const cell = (h: HoleLayout, v: string | number, extra = "") => `<td class="${h.number === startHole ? "is-start" : ""}${extra}" data-gsp-hole-tile="${h.number}">${v}</td>`;
    const tot = withTotal ? [c.par] : null;
    return (
      `<table class="gsp-card"><tbody>` +
      `<tr class="gsp-card-holes"><th>${sv ? "Hål" : "Hole"}</th>${hs.map((h) => cell(h, h.number)).join("")}<th>${sumLabel}</th>${tot ? `<th>TOT</th>` : ""}</tr>` +
      `<tr><th>Par</th>${hs.map((h) => cell(h, h.par, " par" + h.par)).join("")}<td class="sum">${sum((h) => h.par)}</td>${tot ? `<td class="sum tot">${tot[0]}</td>` : ""}</tr>` +
      TEE_IDS.map(
        (t) =>
          `<tr class="gsp-card-tee${t === shown ? " is-tee" : ""}"><th><i class="gsp-tee-dot" style="background:${TEE_INFO[t].css}"></i>${sv ? TEE_INFO[t].sv : TEE_INFO[t].en}</th>` +
          `${hs.map((h) => cell(h, h.tees[t])).join("")}<td class="sum">${thousands(sum((h) => h.tees[t]))}</td>${tot ? `<td class="sum tot">${thousands(courseTeeTotal(id, t) ?? 0)}</td>` : ""}</tr>`,
      ).join("") +
      `<tr><th>Index</th>${hs.map((h) => cell(h, idx[h.number - 1])).join("")}<td class="sum"></td>${tot ? `<td class="sum tot"></td>` : ""}</tr>` +
      `</tbody></table>`
    );
  };
  return (
    `<div class="gsp-card-wrap"><div class="gsp-layout-head"><span>${sv ? "SCOREKORT" : "SCORECARD"}</span><span class="gsp-layout-sig">${sv ? "Index 1 = svåraste hålet" : "Index 1 = hardest hole"}</span></div>` +
    block(0, half, sv ? "UT" : "OUT", false) +
    block(half, c.holes.length, sv ? "IN" : "IN", true) +
    `</div>`
  );
}

/** Facts and the 18 hole tiles for the details panel. `startHole` is marked; tiles carry data-gsp-hole-tile. */
export function renderCourseLayoutHtml(id: string, sv: boolean, startHole: number): string {
  const c = getCourseLayout(id);
  if (!c) return "";
  let scale = Infinity;
  for (const h of c.holes) {
    scale = Math.min(scale, (TILE_H - 12) / (h.maxY - h.minY), (TILE_W - 4) / (h.maxX - h.minX));
  }
  const tee = shownTee();
  const picked = getRoundSetup().tee;
  // the tees with the length of the course from each: a click sets the tee for everyone
  const teeChips = TEE_IDS.map(
    (t) =>
      `<button type="button" class="gsp-tee${t === picked ? " active" : ""}" data-gsp-tee="${t}"><i class="gsp-tee-dot" style="background:${TEE_INFO[t].css}"></i>` +
      `<b>${sv ? TEE_INFO[t].sv : TEE_INFO[t].en}</b><span>${metresLabel(courseTeeTotal(id, t) ?? 0)}</span></button>`,
  ).join("");
  const facts: string[] = [];
  facts.push(sv ? `${c.bunkers} bunkrar` : `${c.bunkers} bunkers`);
  if (c.seaHoles > 0) facts.push(sv ? `${c.seaHoles} hål vid havet` : `${c.seaHoles} holes on the sea`);
  if (c.waterHoles - c.seaHoles > 0) facts.push(sv ? `vatten på ${c.waterHoles - c.seaHoles} hål` : `water on ${c.waterHoles - c.seaHoles} holes`);
  if (c.doglegs > 0) facts.push(sv ? `${c.doglegs} doglegs` : `${c.doglegs} doglegs`);
  if (c.biggestDropM >= 4) facts.push(sv ? `störst fall ${c.biggestDropM} m` : `biggest drop ${c.biggestDropM} m`);
  if (c.biggestClimbM >= 4) facts.push(sv ? `brantaste stigning ${c.biggestClimbM} m` : `steepest climb ${c.biggestClimbM} m`);
  const sig = c.holes.find((h) => h.number === c.signature);
  const sigText = sig
    ? sv
      ? `Signaturhål: nr ${sig.number} · par ${sig.par} · ${sig.tees[tee]} m`
      : `Signature hole: No. ${sig.number} · par ${sig.par} · ${sig.tees[tee]} m`
    : "";
  const mapSvg = renderCourseMapSvg(id, sv, startHole, c.signature, c.holes.map((h) => h.tees[tee]));
  const origin = courseOriginLabel(id, sv);
  const tiles = c.holes
    .map((h) => {
      const cls = "gsp-hole-tile" + (h.number === c.signature ? " signature" : "") + (h.number === startHole ? " is-start" : "");
      const tip = sv
        ? `Hål ${h.number}: par ${h.par}, ${h.tees[tee]} m${h.elevM <= -3 ? `, ${-h.elevM} m nedför` : h.elevM >= 3 ? `, ${h.elevM} m uppför` : ""}${h.bunkers ? `, ${h.bunkers} bunkrar` : ""}${h.sea ? ", vid havet" : h.water ? ", vatten" : ""} — klicka för att starta här`
        : `Hole ${h.number}: par ${h.par}, ${h.tees[tee]} m${h.elevM <= -3 ? `, ${-h.elevM} m downhill` : h.elevM >= 3 ? `, ${h.elevM} m uphill` : ""}${h.bunkers ? `, ${h.bunkers} bunkers` : ""}${h.sea ? ", on the sea" : h.water ? ", water" : ""} — click to start here`;
      return (
        `<button type="button" class="${cls}" data-gsp-hole-tile="${h.number}" title="${tip}">` +
        `<span class="gsp-hole-tile-no">${h.number}</span>${tileSvg(h, scale)}` +
        `<span class="gsp-hole-tile-meta">P${h.par} · ${h.tees[tee]}</span></button>`
      );
    })
    .join("");
  return (
    `<div class="gsp-layout" data-gsp-layout>` +
    `<div class="gsp-layout-head"><span>${sv ? "BANLAYOUT" : "COURSE LAYOUT"}</span><span class="gsp-layout-sig">${sigText}</span></div>` +
    `<div class="gsp-tees" role="group" aria-label="Tee">${teeChips}</div>` +
    `<div class="gsp-layout-facts">${facts.map((f) => `<span>${f}</span>`).join("")}</div>` +
    (mapSvg ? `<div class="gsp-map-wrap">${mapSvg}</div><div class="gsp-layout-origin">${origin ?? ""} · © OpenStreetMap contributors</div>` : "") +
    renderScorecardHtml(id, sv, startHole) +
    `<div class="gsp-layout-grid">${tiles}</div>` +
    `<div class="gsp-layout-note">${sv ? "Kartan visar hela banan med hålen där de ligger. Raden under: varje hål i samma skala. Klicka på ett hål för att starta där." : "The map shows the whole course with every hole where it lies. Below: each hole to the same scale. Click a hole to start there."}</div>` +
    `</div>`
  );
}
