#!/usr/bin/env node
/**
 * Builds every Swingworld golf course from the layout of a real golf course.
 *
 *   node scripts/import-real-layouts.mjs            # all courses
 *   node scripts/import-real-layouts.mjs magic-golf # one course
 *
 * For each course it reads the real course from OpenStreetMap (holes, fairways, greens, bunkers,
 * water, coastline), picks the 18 holes that play as one round, and writes
 *   - the 18 holes in the game's own hole format (shape, length, par, bunkers and water where they
 *     really are), and
 *   - a map of the whole course, with every hole where it lies in relation to the others.
 *
 * Play courses (the themed ones) keep the real shapes at a reduced scale, so a par 4 is still a
 * par 4 for a child; the theme's characters, landmarks and hole names are carried over from the
 * hand-made course they replace (scripts/theme-kits/<id>.json). Real-look courses are full size.
 *
 * Course geometry © OpenStreetMap contributors (ODbL). Elevation: Open-Meteo Elevation API
 * (Copernicus DEM). Raw downloads are cached in $OSM_CACHE (default scripts/.osm-cache) so a
 * second run needs no network.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "..");
const CACHE = process.env.OSM_CACHE || path.join(__dirname, ".osm-cache");
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

/** scale: share of the real size. kit: carry characters / names / landmarks over from the hand-made course. */
export const COURSES = {
  "autumn-ridge": { osm: "rel/5509342", real: "Bro Hof Slott Golf Club", place: ["Upplands-Bro, Sweden", "Upplands-Bro, Sverige"], scale: 1, style: "parkland", file: "autumnRidge", exportName: "AUTUMN_RIDGE_HOLES", kit: true },
  "magic-golf": { osm: "way/871993734", real: "Augusta National Golf Club", place: ["Augusta, Georgia", "Augusta, Georgia"], scale: 1, style: "parkland", file: "magicGolf", exportName: "MAGIC_GOLF_HOLES", kit: true },
  "dino-safari": { osm: "way/237391513", real: "Club de Golf Valderrama", place: ["San Roque, Spain", "San Roque, Spanien"], scale: 1, style: "parkland", file: "dinoSafari", exportName: "DINO_SAFARI_HOLES", kit: true },
  "pirate-island": { osm: "rel/4813858", real: "Harbour Town Golf Links", place: ["Hilton Head Island, South Carolina", "Hilton Head Island, South Carolina"], scale: 1, style: "coastal", file: "pirateIsland", exportName: "PIRATE_ISLAND_HOLES", kit: true },
  "space-hop": { osm: "way/205111637", real: "Whistling Straits", place: ["Kohler, Wisconsin", "Kohler, Wisconsin"], scale: 1, style: "links", file: "spaceHop", exportName: "SPACE_HOP_HOLES", kit: true },
  "candy-land": { osm: "rel/1783123", real: "TPC Sawgrass", place: ["Ponte Vedra Beach, Florida", "Ponte Vedra Beach, Florida"], scale: 1, style: "parkland", file: "candyLand", exportName: "CANDY_LAND_HOLES", kit: true },
  "minecraft-golf": { osm: "way/35679009", real: "Torrey Pines North Course", place: ["La Jolla, California", "La Jolla, Kalifornien"], scale: 1, style: "coastal", file: "minecraftGolf", exportName: "MINECRAFT_GOLF_HOLES", kit: true, blocky: true },
  "pvz-golf": { osm: "rel/337417", real: "Muirfield Village", place: ["Dublin, Ohio", "Dublin, Ohio"], scale: 1, style: "parkland", file: "pvzGolf", exportName: "PVZ_GOLF_HOLES", kit: true },
  "horse-golf": { osm: "way/23401492", real: "Ullna Golf Club", place: ["Åkersberga, Sweden", "Åkersberga, Sverige"], scale: 1, style: "parkland", file: "horseGolf", exportName: "HORSE_GOLF_HOLES", kit: true },
  "robot-golf": { osm: "rel/17647608", real: "Kiawah Island — The Ocean Course", place: ["Kiawah Island, South Carolina", "Kiawah Island, South Carolina"], scale: 1, style: "coastal", file: "robotGolf", exportName: "ROBOT_GOLF_HOLES", kit: true },
  "galekin-minecraft": { osm: "rel/21909524", real: "Torrey Pines South Course", place: ["La Jolla, California", "La Jolla, Kalifornien"], scale: 1, style: "coastal", file: "galekinMinecraft", exportName: "GALEKIN_MINECRAFT_HOLES", kit: true, blocky: true },
  "giant-garden": { osm: "rel/6118977", real: "Falsterbo Golfklubb", place: ["Falsterbo, Sweden", "Falsterbo, Sverige"], scale: 1, style: "parkland", file: "giantGarden", exportName: "GIANT_GARDEN_HOLES", kit: true },
  // Already imported hole by hole (scripts/import-osm-course.mjs): only the course map is made here.
  "pebble-beach": { osm: "rel/3741806", real: "Pebble Beach Golf Links", place: ["Monterey Peninsula, California", "Montereyhalvön, Kalifornien"], scale: 1, style: "coastal", mapOnly: true },
  "st-andrews": { osm: "way/1019045811", real: "St Andrews — Old Course", place: ["St Andrews, Scotland", "St Andrews, Skottland"], scale: 1, style: "links", mapOnly: true },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function toMeters(lat, lon, refLat, refLon) {
  const R = 6371000;
  return [((lon - refLon) * Math.PI) / 180 * Math.cos((refLat * Math.PI) / 180) * R, ((lat - refLat) * Math.PI) / 180 * R];
}
function polyArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}
function centroid(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p[0]; y += p[1]; }
  return [x / pts.length, y / pts.length];
}
/** Best-fit ellipse of a polygon: centre, half-axes, rotation (same convention as the first importer). */
function orientedEllipse(pts) {
  const [cx, cz] = centroid(pts);
  let sxx = 0, szz = 0, sxz = 0;
  for (const [x, z] of pts) { const dx = x - cx, dz = z - cz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
  const n = pts.length; sxx /= n; szz /= n; sxz /= n;
  const theta = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const c = Math.cos(theta), s = Math.sin(theta);
  let maxA = 0, maxB = 0;
  for (const [x, z] of pts) { const dx = x - cx, dz = z - cz; maxA = Math.max(maxA, Math.abs(dx * c + dz * s)); maxB = Math.max(maxB, Math.abs(-dx * s + dz * c)); }
  return { x: cx, z: cz, rx: maxA, rz: maxB, rot: -theta };
}
function distToPolyline(x, z, poly) {
  let best = { dist: Infinity, t: 0, px: 0, pz: 0, seg: 0 }, acc = 0, total = 0;
  for (let i = 0; i < poly.length - 1; i++) total += Math.hypot(poly[i + 1][0] - poly[i][0], poly[i + 1][1] - poly[i][1]);
  for (let i = 0; i < poly.length - 1; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
    const u = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
    const px = ax + dx * u, pz = az + dz * u, d = Math.hypot(x - px, z - pz);
    const len = Math.sqrt(l2);
    if (d < best.dist) best = { dist: d, t: (acc + len * u) / (total || 1), px, pz, seg: i, side: Math.sign(dx * (z - az) - dz * (x - ax)) || 1 };
    acc += len;
  }
  return best;
}
function pointAt(poly, t) {
  let total = 0;
  const lens = [];
  for (let i = 0; i < poly.length - 1; i++) { const l = Math.hypot(poly[i + 1][0] - poly[i][0], poly[i + 1][1] - poly[i][1]); lens.push(l); total += l; }
  let want = clamp(t, 0, 1) * total;
  for (let i = 0; i < lens.length; i++) {
    if (want <= lens[i] || i === lens.length - 1) {
      const u = lens[i] > 0 ? clamp(want / lens[i], 0, 1) : 0;
      const dx = poly[i + 1][0] - poly[i][0], dz = poly[i + 1][1] - poly[i][1], l = lens[i] || 1;
      return { x: poly[i][0] + dx * u, z: poly[i][1] + dz * u, tx: dx / l, tz: dz / l };
    }
    want -= lens[i];
  }
  return { x: poly[0][0], z: poly[0][1], tx: 0, tz: -1 };
}
function simplify(pts, tol) {
  if (pts.length <= 3) return pts;
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [ax, ay] = pts[a], [bx, by] = pts[b], [px, py] = pts[i];
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
      const u = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
      const d = Math.hypot(px - ax - dx * u, py - ay - dy * u);
      if (d > worst) { worst = d; idx = i; }
    }
    if (worst > tol && idx > 0) { keep[idx] = true; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
/** Small deterministic random source, so a re-run gives the same course. */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

async function overpass(query) {
  let last;
  for (let round = 0; round < 2; round++) {
    for (const ep of OVERPASS) {
      try {
        const res = await fetch(ep, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "SwingworldCourseImporter/2.0 (personal golf simulator project)" }, body: "data=" + encodeURIComponent(query), signal: AbortSignal.timeout(90000) });
        const text = await res.text();
        if (res.ok && text.trim().startsWith("{")) return JSON.parse(text);
        last = new Error(`${ep} HTTP ${res.status}`);
      } catch (e) { last = e; }
      await sleep(2500);
    }
  }
  throw last;
}

async function fetchRaw(id, cfg) {
  fs.mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, id + ".json");
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const [kind, num] = cfg.osm.split("/");
  const q = `[out:json][timeout:80];${kind === "rel" ? "rel" : "way"}(${num});map_to_area->.c;
(way["golf"~"^(hole|fairway|green|bunker|tee|water_hazard|lateral_water_hazard)$"](area.c);way["natural"="water"](area.c);relation["natural"="water"](area.c););
out tags geom;`;
  console.log(`[${id}] downloading ${cfg.real} (${cfg.osm})`);
  const data = await overpass(q);
  const els = data.elements || [];
  // coastline near the course (for sea-side holes)
  let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
  for (const e of els) for (const p of e.geometry || []) { minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat); minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon); }
  let coast = [];
  try {
    await sleep(1500);
    const pad = 0.004;
    const cd = await overpass(`[out:json][timeout:40];way["natural"="coastline"](${minLat - pad},${minLon - pad},${maxLat + pad},${maxLon + pad});out geom;`);
    coast = cd.elements || [];
  } catch (e) { console.log(`[${id}] no coastline data (${String(e).slice(0, 60)})`); }
  const raw = { id, osm: cfg.osm, fetchedAt: new Date().toISOString().slice(0, 10), elements: els, coast };
  fs.writeFileSync(file, JSON.stringify(raw));
  return raw;
}

async function fetchElevations(id, coords) {
  const file = path.join(CACHE, id + ".elev.json");
  if (fs.existsSync(file)) { const c = JSON.parse(fs.readFileSync(file, "utf8")); if (c.length === coords.length) return c; }
  const out = [];
  try {
    for (let i = 0; i < coords.length; i += 90) {
      const slice = coords.slice(i, i + 90);
      const url = `https://api.open-meteo.com/v1/elevation?latitude=${slice.map((c) => c[0].toFixed(6)).join(",")}&longitude=${slice.map((c) => c[1].toFixed(6)).join(",")}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      for (let j = 0; j < slice.length; j++) out.push(typeof json.elevation?.[j] === "number" ? json.elevation[j] : 0);
      await sleep(400);
    }
  } catch (e) {
    console.log(`[${id}] no elevation data (${String(e).slice(0, 60)}) — heights are designed instead`);
    return null;
  }
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}

/** The 18 holes that play as one round: where a facility has several courses, follow green -> next tee. */
function pickRound(holeWays, greenCenters) {
  const nearGreen = (p) => { let b = Infinity; for (const g of greenCenters) b = Math.min(b, Math.hypot((p.lat - g.lat) * 111000, (p.lon - g.lon) * 111000 * Math.cos((p.lat * Math.PI) / 180))); return b; };
  const cands = new Map();
  for (const hw of holeWays) {
    const n = Number(hw.tags?.ref);
    if (!Number.isInteger(n) || n < 1 || n > 18) continue;
    const g = hw.geometry;
    const flipped = nearGreen(g[0]) + 15 < nearGreen(g[g.length - 1]);
    const geo = flipped ? [...g].reverse() : g;
    let len = 0;
    for (let i = 0; i < geo.length - 1; i++) len += Math.hypot(...toMeters(geo[i + 1].lat, geo[i + 1].lon, geo[i].lat, geo[i].lon));
    if (!cands.has(n)) cands.set(n, []);
    cands.get(n).push({ n, geo, len, tags: hw.tags, id: hw.id });
  }
  for (let n = 1; n <= 18; n++) if (!cands.has(n)) throw new Error("no hole " + n + " mapped");
  let best = null;
  for (const start of cands.get(1)) {
    const chain = [start];
    let jump = 0;
    for (let n = 2; n <= 18; n++) {
      const prev = chain[chain.length - 1].geo;
      const end = prev[prev.length - 1];
      let pick = null, pd = Infinity;
      for (const c of cands.get(n)) { const d = Math.hypot(...toMeters(c.geo[0].lat, c.geo[0].lon, end.lat, end.lon)); if (d < pd) { pd = d; pick = c; } }
      chain.push(pick);
      jump += pd;
    }
    const total = chain.reduce((s, c) => s + c.len, 0);
    // a real round: short walks between holes, and the full-size course rather than a par-3 loop
    const score = total - jump * 2;
    if (!best || score > best.score) best = { chain, score, total, jump };
  }
  return best.chain;
}

function holeTips(n, par, dist, elevDelta, bunkers, water, oceanSide, dogleg, real) {
  const sv = [`Hål ${n} efter ${real}: par ${par}, ${dist} m`];
  const en = [`Hole ${n} after ${real}: par ${par}, ${dist} m`];
  if (dogleg !== "straight") { sv.push(dogleg === "left" ? "dogleg vänster" : "dogleg höger"); en.push(dogleg === "left" ? "dogleg left" : "dogleg right"); }
  if (elevDelta > 2.5) { sv.push("uppför till green"); en.push("uphill to the green"); }
  else if (elevDelta < -2.5) { sv.push("nedför från tee"); en.push("downhill from the tee"); }
  if (oceanSide) { sv.push(oceanSide === "left" ? "havet längs vänster sida" : "havet längs höger sida"); en.push(oceanSide === "left" ? "the sea all down the left" : "the sea all down the right"); }
  else if (water) { sv.push("vatten i spel"); en.push("water in play"); }
  if (bunkers >= 4) { sv.push(`${bunkers} bunkrar`); en.push(`${bunkers} bunkers`); }
  return { tipSv: sv.join(", ") + ".", tipEn: en.join(", ") + "." };
}

async function buildCourse(id, cfg) {
  const raw = await fetchRaw(id, cfg);
  const els = raw.elements.filter((e) => Array.isArray(e.geometry) && e.geometry.length >= 2);
  const ways = (k) => els.filter((e) => e.tags?.golf === k && e.geometry.length >= 3);
  const greenWays = ways("green"), fairwayWays = ways("fairway"), bunkerWays = ways("bunker"), teeWays = ways("tee");
  const waterWays = els.filter((e) => (e.tags?.golf === "water_hazard" || e.tags?.golf === "lateral_water_hazard" || e.tags?.natural === "water") && e.geometry.length >= 3);
  const greenCenters = greenWays.map((g) => ({ lat: g.geometry.reduce((s, p) => s + p.lat, 0) / g.geometry.length, lon: g.geometry.reduce((s, p) => s + p.lon, 0) / g.geometry.length }));
  const round = pickRound(els.filter((e) => e.tags?.golf === "hole"), greenCenters);

  // ---------- the course map (north up, metres, origin at the south-west corner) ----------
  let refLat = 0, refLon = 0, cnt = 0;
  for (const h of round) for (const p of h.geo) { refLat += p.lat; refLon += p.lon; cnt++; }
  refLat /= cnt; refLon /= cnt;
  const M = (p) => toMeters(p.lat, p.lon, refLat, refLon);
  const holeLines = round.map((h) => h.geo.map(M));
  const nearRound = (pts, reach) => { const [cx, cy] = centroid(pts); return holeLines.some((l) => distToPolyline(cx, cy, l).dist < reach); };
  const mapFeat = (list, reach, tol) => list.map((w) => w.geometry.map(M)).filter((pts) => nearRound(pts, reach)).map((pts) => simplify(pts, tol));
  const mFair = mapFeat(fairwayWays, 70, 2.5), mGreen = mapFeat(greenWays, 45, 1.5), mTee = mapFeat(teeWays, 60, 1.5);
  const mWater = mapFeat(waterWays, 140, 3), mBunker = bunkerWays.map((w) => w.geometry.map(M)).filter((pts) => nearRound(pts, 60)).map((pts) => { const [x, y] = centroid(pts); return [x, y, Math.max(2.5, Math.sqrt(polyArea(pts) / Math.PI))]; });
  const mCoast = (raw.coast || []).map((w) => simplify(w.geometry.map(M), 6));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const l of [...holeLines, ...mFair, ...mGreen]) for (const [x, y] of l) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  // room for the hole numbers, which sit just behind each tee
  const pad = Math.max(70, Math.max(maxX - minX, maxY - minY) * 0.05); minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const q = (pts) => pts.map(([x, y]) => [Math.round(x - minX), Math.round(maxY - y)]);
  const inBox = (pts) => pts.some(([x, y]) => x > minX - 200 && x < maxX + 200 && y > minY - 200 && y < maxY + 200);
  const map = {
    id, real: cfg.real, placeEn: cfg.place[0], placeSv: cfg.place[1], osm: cfg.osm,
    width: Math.round(maxX - minX), height: Math.round(maxY - minY),
    holes: round.map((h, i) => ({ n: i + 1, par: Number(h.tags.par) === 3 || Number(h.tags.par) === 5 ? Number(h.tags.par) : 4, len: Math.round(h.len), line: q(simplify(holeLines[i], 1.5)) })),
    fairways: mFair.map(q), greens: mGreen.map(q), tees: mTee.map(q), water: mWater.map(q),
    bunkers: mBunker.map(([x, y, r]) => [Math.round(x - minX), Math.round(maxY - y), Math.round(r)]),
    coast: mCoast.filter(inBox).map(q),
  };
  const mapDir = path.join(REPO, "src/modes/fantasy/course/realCourses/maps");
  fs.mkdirSync(mapDir, { recursive: true });
  const constName = "COURSE_MAP_" + id.replace(/-/g, "_").toUpperCase();
  fs.writeFileSync(path.join(mapDir, id + ".ts"), `// AUTO-GENERATED by scripts/import-real-layouts.mjs — DO NOT HAND-EDIT\n// Course geometry © OpenStreetMap contributors (ODbL) · ${cfg.real} · ${cfg.osm}\nimport type { RealCourseMap } from "./types";\n\nexport const ${constName}: RealCourseMap = ${JSON.stringify(map)};\n`);
  console.log(`[${id}] map: ${map.width}×${map.height} m, ${map.fairways.length} fairways, ${map.greens.length} greens, ${map.bunkers.length} bunkers, ${map.water.length} waters, ${map.coast.length} coast lines`);
  if (cfg.mapOnly) return { id, map };

  // ---------- the 18 holes in the game's format ----------
  const kitFile = path.join(__dirname, "theme-kits", id + ".json");
  const kit = cfg.kit && fs.existsSync(kitFile) ? JSON.parse(fs.readFileSync(kitFile, "utf8")).holes : null;
  const elevPts = [];
  for (const h of round) {
    const g = h.geo, tee = g[0], green = g[g.length - 1], mid = g[Math.floor(g.length / 2)];
    const dLat = green.lat - tee.lat, dLon = green.lon - tee.lon, len = Math.hypot(dLat, dLon) || 1e-5;
    elevPts.push([tee.lat, tee.lon], [mid.lat, mid.lon], [green.lat, green.lon], [green.lat + (dLat / len) * 0.0007, green.lon + (dLon / len) * 0.0007]);
  }
  const elev = await fetchElevations(id, elevPts);
  const S = cfg.scale;
  const sizeS = Math.max(S, 0.72); // greens, fairway widths and bunkers shrink less than the lengths
  const holes = [];
  let totalPar = 0, totalDist = 0, nb = 0, nw = 0, flatFixed = 0;
  for (let idx = 0; idx < 18; idx++) {
    const h = round[idx];
    const n = idx + 1;
    const rand = rng(n * 7919 + id.length * 104729 + id.charCodeAt(0) * 31);
    const rawPar = Number(h.tags.par);
    const g = h.geo;
    const en = g.map((p) => toMeters(p.lat, p.lon, g[0].lat, g[0].lon));
    const end = en[en.length - 1];
    const chord = Math.hypot(end[0], end[1]) || 1;
    const fE = end[0] / chord, fN = end[1] / chord, rE = fN, rN = -fE;
    // a short hole is not shrunk below a proper par 3
    let rawLen = 0;
    for (let i = 0; i < en.length - 1; i++) rawLen += Math.hypot(en[i + 1][0] - en[i][0], en[i + 1][1] - en[i][1]);
    const hs = S < 1 ? clamp(S, 72 / rawLen, 255 / rawLen) : S;
    const local = (lat, lon) => { const [e, nn] = toMeters(lat, lon, g[0].lat, g[0].lon); return [(e * rE + nn * rN) * hs, -(e * fE + nn * fN) * hs]; };
    const line = g.map((p) => local(p.lat, p.lon));
    line[0] = [0, 0];
    let dist = 0;
    for (let i = 0; i < line.length - 1; i++) dist += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    const distanceM = Math.round(dist);
    // Par has to make sense for the length that is actually played here: where the mapped line is
    // far shorter or longer than the par on the map allows (a forward tee, an unmapped back tee),
    // the par follows the length.
    let par = rawPar === 3 || rawPar === 5 ? rawPar : 4;
    if (par === 5 && distanceM < 400) par = 4;
    if (par === 4 && distanceM < 215) par = 3;
    if (par === 3 && distanceM > 255) par = 4;
    if (par === 4 && distanceM > 500) par = 5;
    if (par !== rawPar && rawPar) console.log(`[${id}] hole ${n}: mapped par ${rawPar} at ${distanceM} m plays as par ${par}`);
    let waypoints = simplify(line, 1.2).map(([x, z]) => [r1(x), r1(z)]);
    if (waypoints.length === 2) waypoints = [waypoints[0], [r1((waypoints[0][0] + waypoints[1][0]) / 2), r1((waypoints[0][1] + waypoints[1][1]) / 2)], waypoints[1]];
    const greenPos = waypoints[waypoints.length - 1];
    let dev = 0;
    for (const [wx] of waypoints) if (Math.abs(wx) > Math.abs(dev)) dev = wx;
    const dogleg = dev > 12 * Math.max(hs, 0.6) ? "right" : dev < -12 * Math.max(hs, 0.6) ? "left" : "straight";

    const sizeK = hs < 1 ? sizeS : 1;
    let greenRadius = hs < 1 ? 11 : 12.5, bestG = 35 * Math.max(hs, 0.6);
    for (const gw of greenWays) {
      const pts = gw.geometry.map((p) => local(p.lat, p.lon));
      const [cx, cz] = centroid(pts), d = Math.hypot(cx - greenPos[0], cz - greenPos[1]);
      if (d < bestG) { bestG = d; const eff = Math.sqrt(polyArea(pts) / Math.PI) / hs; if (eff >= 6 && eff <= 30) greenRadius = r1(clamp(eff * 0.85 * sizeK, 9.5, 17)); }
    }
    let fairwayWidth = hs < 1 ? 21 : 27;
    for (const fw of fairwayWays) {
      const pts = fw.geometry.map((p) => local(p.lat, p.lon));
      const ell = orientedEllipse(pts);
      if (distToPolyline(ell.x, ell.z, waypoints).dist < 28 * Math.max(hs, 0.6)) {
        const narrow = (Math.min(ell.rx, ell.rz) * 2) / hs;
        if (narrow >= 16 && narrow <= 60) { fairwayWidth = Math.round(clamp(narrow * 0.9 * sizeK, hs < 1 ? 18 : 20, hs < 1 ? 30 : 38)); break; }
      }
    }

    const candB = [];
    for (const bw of bunkerWays) {
      const pts = bw.geometry.map((p) => local(p.lat, p.lon));
      const ell = orientedEllipse(pts);
      if (ell.z > 10 * hs || ell.z < greenPos[1] - 28 * Math.max(hs, 0.6)) continue;
      const cl = distToPolyline(ell.x, ell.z, waypoints);
      if (cl.dist > 52 * Math.max(hs, 0.6)) continue;
      if (Math.hypot(ell.x, ell.z) < 16) continue;
      if (Math.hypot(ell.x - greenPos[0], ell.z - greenPos[1]) < greenRadius * 0.78) continue;
      const k = sizeK / hs;
      // The game shapes the ground beyond the first cut into ridges, dunes and sea cliffs, so a bunker
      // that really lies far out in the rough is brought in to flank the fairway on the same side.
      const reachB = Math.max(clamp(ell.rx * k, 2.6, 10.5), clamp(ell.rz * k, 2.4, 10.5));
      // (block worlds step the ground in terraces right outside the fairway: there the sand stays on the short grass)
      const maxLat = cfg.blocky ? Math.max(fairwayWidth * 0.12, fairwayWidth * 0.5 - reachB * 0.75) : Math.max(fairwayWidth * 0.2, fairwayWidth * 0.5 + 10 - reachB);
      let bx = ell.x, bz = ell.z;
      if (cl.dist > maxLat) { bx = cl.px + ((ell.x - cl.px) / cl.dist) * maxLat; bz = cl.pz + ((ell.z - cl.pz) / cl.dist) * maxLat; }
      if (Math.hypot(bx, bz) < 16 || Math.hypot(bx - greenPos[0], bz - greenPos[1]) < greenRadius * 0.78) continue;
      candB.push({ d: cl.dist, area: ell.rx * ell.rz, spec: { x: r1(bx), z: r1(bz), rx: r1(clamp(ell.rx * k, 2.6, 10.5)), rz: r1(clamp(ell.rz * k, 2.4, 10.5)), rot: r2(ell.rot) } });
    }
    // nearest first, and never two on top of each other (a course with a thousand pot bunkers still plays)
    candB.sort((a, b) => a.d - b.d);
    const bunkers = [];
    for (const c of candB) {
      if (bunkers.length >= (hs < 1 ? 7 : 12)) break;
      if (bunkers.some((o) => Math.hypot(o.x - c.spec.x, o.z - c.spec.z) < Math.max(o.rx, o.rz) + Math.max(c.spec.rx, c.spec.rz) + 1.5)) continue;
      bunkers.push(c.spec);
    }

    const waterHazards = [];
    for (const ww of waterWays) {
      const pts = ww.geometry.map((p) => local(p.lat, p.lon));
      const ell = orientedEllipse(pts);
      if (ell.z > 25 * hs || ell.z < greenPos[1] - 50 * Math.max(hs, 0.6)) continue;
      const cl = distToPolyline(ell.x, ell.z, waypoints);
      if (cl.dist > 85 * Math.max(hs, 0.6)) continue;
      if (Math.hypot(ell.x, ell.z) < 18) continue;
      if (Math.hypot(ell.x - greenPos[0], ell.z - greenPos[1]) < greenRadius + 6) continue;
      const rx = clamp(ell.rx, 5, 45), rz = clamp(ell.rz, 4, 45);
      // A pond is drawn as an ellipse. Where the real water lies wholly to one side of the line of
      // play, the ellipse must not swallow the fairway: it is moved out until it only laps the edge.
      // Water that really crosses the line (a burn, a forced carry) stays where it is.
      let wx = ell.x, wz = ell.z;
      let sidePos = 0, sideNeg = 0, nearest = Infinity;
      for (const [px, pz] of pts) { const c = distToPolyline(px, pz, waypoints); nearest = Math.min(nearest, c.dist); if (c.dist > 3) { if (c.side > 0) sidePos++; else sideNeg++; } }
      const crosses = Math.min(sidePos, sideNeg) > Math.max(2, pts.length * 0.12);
      if (!crosses) {
        const reach = (rx + rz) / 2;
        const want = Math.max(nearest, fairwayWidth * 0.32) + reach;
        if (cl.dist < want && cl.dist > 0.01) { wx = cl.px + ((ell.x - cl.px) / cl.dist) * want; wz = cl.pz + ((ell.z - cl.pz) / cl.dist) * want; }
      }
      if (Math.hypot(wx, wz) < 18 + (rx + rz) / 2 * 0.6) continue;
      if (Math.hypot(wx - greenPos[0], wz - greenPos[1]) < greenRadius + 6) continue;
      waterHazards.push({ x: r1(wx), z: r1(wz), rx: r1(rx), rz: r1(rz), rot: r2(ell.rot), kind: Math.max(rx, rz) > Math.min(rx, rz) * 2.4 ? "stream" : "pond" });
      if (waterHazards.length >= 5) break;
    }

    // sea-side holes: the coastline runs along one side for much of the hole
    let oceanSide = null;
    if (raw.coast?.length) {
      let left = 0, right = 0;
      for (let k = 2; k <= 9; k++) {
        const p = pointAt(waypoints, k / 10);
        let bd = Infinity, bs = 0;
        for (const cw of raw.coast) for (const cp of cw.geometry) { const [x, z] = local(cp.lat, cp.lon); const d = Math.hypot(x - p.x, z - p.z); if (d < bd) { bd = d; bs = Math.sign(p.tx * (z - p.z) - p.tz * (x - p.x)); } }
        if (bd < 130 * Math.max(hs, 0.6)) { if (bs > 0) right++; else left++; }
      }
      if (right >= 4 && right > left) oceanSide = "right"; else if (left >= 4 && left > right) oceanSide = "left";
    }
    if (oceanSide) {
      const sign = oceanSide === "right" ? 1 : -1;
      // (a hole that bends toward the sea keeps its fairway: the bay lies outside the bend)
      const bow = Math.max(0, ...waypoints.map((w) => sign * w[0]));
      waterHazards.push({ x: r1(sign * (fairwayWidth * 0.5 + 48 + bow)), z: r1(greenPos[1] * 0.55), rx: 38, rz: r1(Math.max(55, Math.abs(greenPos[1]) * 0.58)), rot: 0, kind: "bay" });
    }

    // ---------- heights: the real ones where the land has any, designed ones where it is flat ----------
    const e0 = elev ? elev[idx * 4] : 0, e1 = elev ? elev[idx * 4 + 1] : 0, e2 = elev ? elev[idx * 4 + 2] : 0, e3 = elev ? elev[idx * 4 + 3] : 0;
    const baseLift = oceanSide ? 4.5 : 2.8;
    const lo = Math.min(e0, e1, e2);
    let teeElevation = clamp(baseLift + (e0 - lo) * 0.75, 2.2, 22);
    let greenElevation = clamp(baseLift + (e2 - lo) * 0.75, 2.2, 22);
    const relief = Math.max(Math.abs(e2 - e0), Math.abs(e3 - e2));
    let hillAmplitude = clamp(cfg.style === "links" ? 5.5 + relief * 0.35 : 8 + relief * 0.55, 5.5, 18);
    const mounds = [];
    if (Math.abs(teeElevation - greenElevation) < 1.6) {
      // No pancakes: a flat hole gets a shape of its own — a raised tee, a green on a shelf, or a
      // green down in a hollow — and the size of it varies from hole to hole.
      flatFixed++;
      const kind = (n + Math.floor(rand() * 3)) % 3;
      const amt = (cfg.style === "links" ? 1.8 : 2.6) + rand() * (cfg.style === "links" ? 2.4 : 4.2);
      if (kind === 0) teeElevation += amt; else if (kind === 1) greenElevation += amt; else { teeElevation += amt * 0.8; greenElevation += amt * 0.25; }
      hillAmplitude = clamp(hillAmplitude + 1.5 + rand() * 3, 5.5, 18);
    }
    // rolling ground beside the line of play: two or three hills of different sizes on alternating sides
    const hills = 2 + Math.floor(rand() * 2);
    for (let k = 0; k < hills; k++) {
      const t = 0.22 + (k + rand() * 0.6) * (0.6 / hills);
      const p = pointAt(waypoints, t);
      const side = (k + n) % 2 === 0 ? 1 : -1;
      const off = fairwayWidth * 0.5 + 20 + rand() * 22;
      const hgt = (cfg.style === "links" ? 2.2 : 3) + rand() * (cfg.style === "links" ? 3.2 : 5.5);
      mounds.push({ x: r1(p.x + -p.tz * side * off), z: r1(p.z + p.tx * side * off), radius: Math.round(26 + rand() * 22), height: r1(hgt) });
    }
    if (e3 - e2 > 2.5) mounds.push({ x: r1(greenPos[0]), z: r1(greenPos[1] - 68 * Math.max(hs, 0.7)), radius: 64, height: r1(clamp(8 + (e3 - e2) * 0.8, 10, 26)) });

    // ---------- the theme: names, landmark and characters from the hand-made hole it replaces ----------
    const old = kit ? kit[idx] : null;
    const features = [];
    if (old?.features?.length) {
      const oldLine = old.waypoints;
      for (const f of old.features) {
        const cl = distToPolyline(f.x, f.z, oldLine);
        const p = pointAt(waypoints, clamp(cl.t, 0.06, 0.97));
        const lateral = cl.dist * cl.side;
        features.push({ ...f, x: r1(p.x + -p.tz * lateral), z: r1(p.z + p.tx * lateral) });
      }
    }
    const tips = holeTips(n, par, distanceM, e2 - e0, bunkers.length, waterHazards.length > 0, oceanSide, dogleg, cfg.real);
    const spec = {
      holeNumber: n, par, distanceM,
      nameSv: old?.nameSv ?? h.tags.name ?? `Hål ${n}`, nameEn: old?.nameEn ?? h.tags.name ?? `Hole ${n}`,
      tipSv: tips.tipSv, tipEn: tips.tipEn,
      teePos: [0, 0], greenPos, greenRadius, fairwayWidth, waypoints,
      teeElevation: r1(teeElevation), greenElevation: r1(greenElevation), hillAmplitude: r1(hillAmplitude),
      waterLevel: oceanSide ? -1.4 : -0.8,
      ...(oceanSide ? { coastal: true, terrainLayout: oceanSide === "right" ? "coastal-right" : "coastal-left" } : old?.terrainLayout && !String(old.terrainLayout).startsWith("coastal") ? { terrainLayout: old.terrainLayout } : {}),
      ...(old?.foliageLayout ? { foliageLayout: old.foliageLayout } : {}),
      bunkers, waterHazards, mounds, features,
      ...(old?.signatureLandmark ? { signatureLandmark: old.signatureLandmark } : {}),
    };
    // a stream across the line of play gets its bridge
    const crossing = waterHazards.find((w) => w.kind === "stream" && distToPolyline(w.x, w.z, waypoints).dist < fairwayWidth * 0.6);
    if (crossing) { const c = distToPolyline(crossing.x, crossing.z, waypoints); spec.hasBridge = true; spec.bridgePos = [r1(c.px), r1(c.pz)]; }
    holes.push(spec);
    totalPar += par; totalDist += distanceM; nb += bunkers.length; nw += waterHazards.length;
  }

  const meta = { id, realCourse: cfg.real, placeEn: cfg.place[0], placeSv: cfg.place[1], osmSource: cfg.osm, scale: S, importedAt: raw.fetchedAt, holeCount: 18, totalPar, totalDistanceM: totalDist, bunkerCount: nb, waterHazardCount: nw, elevation: elev ? "Open-Meteo Elevation API (Copernicus DEM)" : "designed" };
  const out = path.join(REPO, "src/modes/fantasy/course/realCourses", cfg.file + ".ts");
  const metaName = cfg.exportName.replace(/_HOLES$/, "_SOURCE");
  fs.writeFileSync(out, `// AUTO-GENERATED by scripts/import-real-layouts.mjs — DO NOT HAND-EDIT\n// Layout after ${cfg.real} (${cfg.place[0]}), ${S === 1 ? "full size" : "at " + Math.round(S * 100) + " % of full size"}.\n// Course geometry © OpenStreetMap contributors (ODbL) · Source: ${cfg.osm}\n// Elevation: ${meta.elevation} · Imported: ${meta.importedAt}\n\nimport type { GolfHoleSpec } from "../courseTypes";\n\nexport const ${metaName} = ${JSON.stringify(meta, null, 2)} as const;\n\nexport const ${cfg.exportName}: GolfHoleSpec[] = ${JSON.stringify(holes, null, 2)} as GolfHoleSpec[];\n`);
  console.log(`[${id}] ${cfg.real}: par ${totalPar}, ${totalDist} m, ${nb} bunkers, ${nw} waters, ${flatFixed} flat holes shaped, lengths ${Math.min(...holes.map((x) => x.distanceM))}–${Math.max(...holes.map((x) => x.distanceM))} m`);
  return { id, map, holes, meta };
}

const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
for (const [id, cfg] of Object.entries(COURSES)) {
  if (only.length && !only.includes(id)) continue;
  try { await buildCourse(id, cfg); } catch (e) { console.error(`[${id}] FAILED: ${e?.message || e}`); process.exitCode = 1; }
}
