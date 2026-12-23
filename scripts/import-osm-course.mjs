#!/usr/bin/env node
/**
 * Reusable OpenStreetMap (Overpass) + Elevation (Open-Meteo DEM) Real Golf Course Importer
 * for Swingworld.
 *
 * Usage:
 *   node scripts/import-osm-course.mjs --preset pebble-beach
 *   node scripts/import-osm-course.mjs --preset st-andrews
 *   node scripts/import-osm-course.mjs --id hills-gk --osm-rel 123456 --name-en "Hills Golf Club" --name-sv "Hills GK"
 *
 * Data attribution:
 *   Course geometry © OpenStreetMap contributors (ODbL)
 *   Elevation data via Open-Meteo Elevation API (Copernicus DEM)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const OVERPASS_ENDPOINTS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const ELEVATION_ENDPOINT = "https://api.open-meteo.com/v1/elevation";

const PRESETS = {
  "pebble-beach": {
    id: "pebble-beach",
    exportName: "PEBBLE_BEACH_HOLES",
    metaExportName: "PEBBLE_BEACH_META",
    outFile: "src/modes/fantasy/course/realCourses/pebbleBeach.ts",
    osmType: "rel",
    osmId: 3741806,
    nameEn: "Pebble Beach Golf Links",
    nameSv: "Pebble Beach Golf Links",
    locationEn: "Monterey Peninsula, California",
    locationSv: "Montereyhalvön, Kalifornien",
    style: "coastal",
    defaultFairwayWidth: 26,
    defaultGreenRadius: 11.2,
    oceanHoles: {
      // Side of Carmel Bay / Stillwater Cove relative to hole tee->green direction
      4: "right",
      5: "right",
      6: "right",
      7: "right",
      8: "right",
      9: "right",
      10: "right",
      17: "left",
      18: "left",
    },
    holeNames: {
      1: ["Opening Dogleg", "Öppningshålet"],
      2: ["Cypress Corridor", "Cypresskorridoren"],
      3: ["The Turn", "Vändningen"],
      4: ["Carmel Bay", "Carmelbukten"],
      5: ["Stillwater Point", "Stillwater Point"],
      6: ["The Cliffs", "Klipporna"],
      7: ["The Iconic Short", "Ikoniska Sjuan"],
      8: ["The Ocean Chasm", "Klippravinen"],
      9: ["Carmel Beach", "Carmelstranden"],
      10: ["Beachside Ten", "Strandhålet"],
      11: ["Inland Climb", "Uppförsbacken"],
      12: ["Twin Bunkers", "Tvillingbunkrarna"],
      13: ["The Valley", "Dalen"],
      14: ["The Long Climb", "Långa Par 5"],
      15: ["Del Monte Pines", "Tallskogen"],
      16: ["The Valley Drop", "Dalsänkan"],
      17: ["The Hourglass", "Timglasgreenen"],
      18: ["Stillwater Finale", "Finalen vid Havet"],
    },
  },
  "st-andrews": {
    id: "st-andrews",
    exportName: "ST_ANDREWS_HOLES",
    metaExportName: "ST_ANDREWS_META",
    outFile: "src/modes/fantasy/course/realCourses/stAndrews.ts",
    osmType: "way",
    osmId: 1019045811,
    nameEn: "St Andrews — Old Course",
    nameSv: "St Andrews — Old Course",
    locationEn: "St Andrews, Scotland",
    locationSv: "St Andrews, Skottland",
    style: "links",
    defaultFairwayWidth: 34,
    defaultGreenRadius: 14.5,
    oceanHoles: {
      // North Sea / West Sands flanks the outward/inward links subtly
    },
    holeNames: {
      1: ["Burn", "Burn (Swilcanbäcken)"],
      2: ["Dyke", "Dyke"],
      3: ["Cartgate (Out)", "Cartgate (Ut)"],
      4: ["Ginger Beer", "Ginger Beer"],
      5: ["Hole O'Cross (Out)", "Hole O'Cross (Ut)"],
      6: ["Heathery (Out)", "Heathery (Ut)"],
      7: ["High (Out)", "High (Ut)"],
      8: ["Short", "Short"],
      9: ["End", "End"],
      10: ["Bobby Jones", "Bobby Jones"],
      11: ["High (In)", "High (In)"],
      12: ["Heathery (In)", "Heathery (In)"],
      13: ["Hole O'Cross (In)", "Hole O'Cross (In)"],
      14: ["Long", "Long"],
      15: ["Cartgate (In)", "Cartgate (In)"],
      16: ["Corner of the Dyke", "Corner of the Dyke"],
      17: ["Road", "Road Hole"],
      18: ["Tom Morris", "Tom Morris"],
    },
  },
};

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      args[k] = v;
    }
  }
  return args;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

// Equirectangular local meter projection around a reference lat/lon
function latLonToMeters(lat, lon, refLat, refLon) {
  const R = 6371000;
  const dLat = ((lat - refLat) * Math.PI) / 180;
  const dLon = ((lon - refLon) * Math.PI) / 180;
  const x = dLon * Math.cos((refLat * Math.PI) / 180) * R; // East (+)
  const y = dLat * R; // North (+)
  return [x, y];
}

function polyCentroid(pts) {
  if (!pts || pts.length === 0) return [0, 0];
  let sx = 0, sy = 0;
  const n = pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]
    ? pts.length - 1
    : pts.length;
  for (let i = 0; i < n; i++) {
    sx += pts[i][0];
    sy += pts[i][1];
  }
  return [sx / Math.max(1, n), sy / Math.max(1, n)];
}

function polyArea(pts) {
  if (!pts || pts.length < 3) return 0;
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) * 0.5;
}

// Principal axis & oriented bounding semi-axes for a polygon in local (x, z)
function orientedEllipse(pts) {
  const [cx, cz] = polyCentroid(pts);
  if (pts.length < 3) return { x: cx, z: cz, rx: 4, rz: 4, rot: 0 };
  let cxx = 0, czz = 0, cxz = 0;
  for (const [px, pz] of pts) {
    const dx = px - cx;
    const dz = pz - cz;
    cxx += dx * dx;
    czz += dz * dz;
    cxz += dx * dz;
  }
  const rot = 0.5 * Math.atan2(2 * cxz, cxx - czz);
  const c = Math.cos(-rot);
  const s = Math.sin(-rot);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [px, pz] of pts) {
    const dx = px - cx;
    const dz = pz - cz;
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (lx < minX) minX = lx;
    if (lx > maxX) maxX = lx;
    if (lz < minZ) minZ = lz;
    if (lz > maxZ) maxZ = lz;
  }
  return {
    x: cx,
    z: cz,
    rx: (maxX - minX) * 0.5,
    rz: (maxZ - minZ) * 0.5,
    rot,
  };
}

function distToPolyline(x, z, poly) {
  let best = Infinity;
  let bestT = 0;
  let totalLen = 0;
  const segLens = [];
  for (let i = 0; i < poly.length - 1; i++) {
    const l = Math.hypot(poly[i + 1][0] - poly[i][0], poly[i + 1][1] - poly[i][1]);
    segLens.push(l);
    totalLen += l;
  }
  let acc = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    const [ax, az] = poly[i];
    const [bx, bz] = poly[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const u = l2 > 1e-6 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
    const px = ax + dx * u;
    const pz = az + dz * u;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) {
      best = d;
      bestT = totalLen > 1e-6 ? (acc + segLens[i] * u) / totalLen : 0;
    }
    acc += segLens[i];
  }
  return { dist: best, t: bestT };
}

async function queryOverpass(query) {
  let lastErr;
  for (const ep of OVERPASS_ENDPOINTS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(ep, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "SwingworldCourseImporter/1.0",
          },
          body: "data=" + encodeURIComponent(query),
          signal: AbortSignal.timeout(30000),
        });
        const text = await res.text();
        if (!res.ok || !text.trim().startsWith("{")) {
          lastErr = new Error(`${ep} HTTP ${res.status}: ${text.slice(0, 80)}`);
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        return { endpoint: ep, data: JSON.parse(text) };
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }
  throw lastErr || new Error("All Overpass endpoints failed");
}

async function fetchElevations(coords) {
  // coords: Array<[lat, lon]>, Open-Meteo supports up to 100 per call
  const out = new Array(coords.length).fill(0);
  const BATCH = 90;
  for (let i = 0; i < coords.length; i += BATCH) {
    const slice = coords.slice(i, i + BATCH);
    const lats = slice.map((c) => c[0].toFixed(6)).join(",");
    const lons = slice.map((c) => c[1].toFixed(6)).join(",");
    const url = `${ELEVATION_ENDPOINT}?latitude=${lats}&longitude=${lons}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`Open-Meteo Elevation HTTP ${res.status}`);
    const json = await res.json();
    const vals = json.elevation || [];
    for (let j = 0; j < slice.length; j++) {
      out[i + j] = typeof vals[j] === "number" ? vals[j] : 0;
    }
  }
  return out;
}

function buildHoleTips(holeNum, par, distM, elevDelta, bunkerCount, hasWater, oceanSide, doglegDir) {
  const elevSv = elevDelta >= 3 ? "uppförsbacke" : elevDelta <= -3 ? "nerförsbacke" : "jämn höjd";
  const elevEn = elevDelta >= 3 ? "uphill" : elevDelta <= -3 ? "downhill" : "level";
  const shapeSv = doglegDir === "left" ? "dogleg vänster" : doglegDir === "right" ? "dogleg höger" : "rak sträckning";
  const shapeEn = doglegDir === "left" ? "dogleg left" : doglegDir === "right" ? "dogleg right" : "straight line";
  const oceanSv = oceanSide ? ` med havet längs ${oceanSide === "right" ? "högersidan" : "vänstersidan"}` : "";
  const oceanEn = oceanSide ? ` with ocean cliffs along the ${oceanSide}` : "";
  const waterSv = !oceanSide && hasWater ? " och vattenhinder i spel" : "";
  const waterEn = !oceanSide && hasWater ? " and water in play" : "";
  const bunkSv = bunkerCount > 0 ? ` — ${bunkerCount} bunkrar vaktar linjen.` : ".";
  const bunkEn = bunkerCount > 0 ? ` — ${bunkerCount} bunkers guard the line.` : ".";
  return {
    tipSv: `Verkligt hål #${holeNum}: Par ${par} (${distM} m), ${shapeSv} i ${elevSv}${oceanSv}${waterSv}${bunkSv}`,
    tipEn: `Real hole #${holeNum}: Par ${par} (${distM} m), ${shapeEn} playing ${elevEn}${oceanEn}${waterEn}${bunkEn}`,
  };
}

async function importCourse(cfg) {
  console.log(`[import-osm-course] Fetching OSM data for ${cfg.nameEn}...`);
  const areaExpr = cfg.bbox
    ? null
    : `${cfg.osmType}(${cfg.osmId});map_to_area->.course;`;

  const filter = cfg.bbox ? `(${cfg.bbox})` : "(area.course)";
  const overpassQuery = `[out:json][timeout:30];
${areaExpr || ""}
(
  way["golf"="hole"]${filter};
  way["golf"="bunker"]${filter};
  way["golf"="green"]${filter};
  way["golf"="fairway"]${filter};
  way["golf"="water_hazard"]${filter};
  way["natural"="water"]${filter};
);
out tags geom;`;

  const { endpoint, data } = await queryOverpass(overpassQuery);
  const elements = data.elements || [];
  console.log(`[import-osm-course] Fetched ${elements.length} OSM ways via ${endpoint}`);

  const holeWays = elements
    .filter((e) => e.tags?.golf === "hole" && Array.isArray(e.geometry) && e.geometry.length >= 2)
    .sort((a, b) => Number(a.tags?.ref) - Number(b.tags?.ref));

  // Deduplicate by hole number 1..18 (keep longest geometry if duplicates exist)
  const byRef = new Map();
  for (const hw of holeWays) {
    const n = Number(hw.tags?.ref);
    if (!Number.isInteger(n) || n < 1 || n > 18) continue;
    const prev = byRef.get(n);
    if (!prev || hw.geometry.length > prev.geometry.length) byRef.set(n, hw);
  }
  const orderedHoles = Array.from(byRef.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, hw]) => hw);

  if (orderedHoles.length !== 18) {
    throw new Error(`Expected 18 holes, found ${orderedHoles.length} (refs: ${orderedHoles.map((h) => h.tags?.ref).join(",")})`);
  }

  const bunkerWays = elements.filter((e) => e.tags?.golf === "bunker" && e.geometry?.length >= 3);
  const greenWays = elements.filter((e) => e.tags?.golf === "green" && e.geometry?.length >= 3);
  const fairwayWays = elements.filter((e) => e.tags?.golf === "fairway" && e.geometry?.length >= 3);
  const waterWays = elements.filter(
    (e) => (e.tags?.golf === "water_hazard" || e.tags?.natural === "water") && e.geometry?.length >= 3,
  );

  // Batch elevation queries for all holes: tee, midpoints, green, plus left/right/behind-green relief samples
  const elevPoints = [];
  const holeElevIndices = [];
  for (const hw of orderedHoles) {
    const g = hw.geometry;
    const tee = g[0];
    const green = g[g.length - 1];
    const mid = g[Math.floor(g.length / 2)];
    // Offset ~75m behind green along tee->green vector
    const dLat = green.lat - tee.lat;
    const dLon = green.lon - tee.lon;
    const len = Math.hypot(dLat, dLon) || 1e-5;
    const behindLat = green.lat + (dLat / len) * 0.0007;
    const behindLon = green.lon + (dLon / len) * 0.0007;
    const baseIdx = elevPoints.length;
    elevPoints.push([tee.lat, tee.lon], [mid.lat, mid.lon], [green.lat, green.lon], [behindLat, behindLon]);
    holeElevIndices.push(baseIdx);
  }

  console.log(`[import-osm-course] Fetching DEM elevation for ${elevPoints.length} points from Open-Meteo...`);
  const elevations = await fetchElevations(elevPoints);
  const minCourseElev = Math.min(...elevations);

  const golfHoles = [];
  let totalPar = 0;
  let totalDistanceM = 0;
  let totalBunkersUsed = 0;
  let totalWaterUsed = 0;

  const greenCentersLatLon = greenWays.map((gw) => {
    const n = gw.geometry.length;
    return { lat: gw.geometry.reduce((s, p) => s + p.lat, 0) / n, lon: gw.geometry.reduce((s, p) => s + p.lon, 0) / n };
  });
  const distToNearestGreen = (pt) => {
    if (greenCentersLatLon.length === 0) return Infinity;
    let best = Infinity;
    for (const gc of greenCentersLatLon) {
      const d = Math.hypot((pt.lat - gc.lat) * 111000, (pt.lon - gc.lon) * 111000 * Math.cos((pt.lat * Math.PI) / 180));
      if (d < best) best = d;
    }
    return best;
  };
  for (let idx = 0; idx < orderedHoles.length; idx++) {
    const hw = orderedHoles[idx];
    const holeNumber = Number(hw.tags.ref);
    const rawPar = Number(hw.tags.par);
    const par = rawPar === 3 || rawPar === 5 ? rawPar : 4;
    const rawG = hw.geometry;
    const g = distToNearestGreen(rawG[0]) + 15 < distToNearestGreen(rawG[rawG.length - 1]) ? [...rawG].reverse() : rawG;

    const refLat = g[0].lat;
    const refLon = g[0].lon;

    // Convert hole polyline to East/North meters from tee
    const enPts = g.map((p) => latLonToMeters(p.lat, p.lon, refLat, refLon));
    const endEN = enPts[enPts.length - 1];

    // Primary forward axis: tee -> green chord (so green is always directly ahead on -Z, and doglegs curve naturally in X!)
    const chordLen = Math.hypot(endEN[0], endEN[1]) || 1;
    const fwdE = endEN[0] / chordLen;
    const fwdN = endEN[1] / chordLen;
    // Right vector (clockwise 90 deg from forward in East-North plane): (fwdN, -fwdE)
    const rightE = fwdN;
    const rightN = -fwdE;

    const toLocalXZ = (lat, lon) => {
      const [e, n] = latLonToMeters(lat, lon, refLat, refLon);
      const x = e * rightE + n * rightN; // +X = right of tee->green
      const z = -(e * fwdE + n * fwdN);  // -Z = forward toward green
      return [x, z];
    };

    const localPoly = g.map((p) => toLocalXZ(p.lat, p.lon));
    // Ensure teePos is exact [0, 0]
    localPoly[0] = [0, 0];

    // Compute true polyline distance in meters
    let polyDist = 0;
    for (let i = 0; i < localPoly.length - 1; i++) {
      polyDist += Math.hypot(localPoly[i + 1][0] - localPoly[i][0], localPoly[i + 1][1] - localPoly[i][1]);
    }
    const distanceM = Math.round(polyDist);

    // Ensure at least 3 waypoints for smooth Catmull-Rom spline
    let waypoints = localPoly.map(([x, z]) => [round1(x), round1(z)]);
    if (waypoints.length === 2) {
      waypoints = [
        waypoints[0],
        [round1((waypoints[0][0] + waypoints[1][0]) * 0.5), round1((waypoints[0][1] + waypoints[1][1]) * 0.5)],
        waypoints[1],
      ];
    }

    const teePos = [0, 0];
    const greenPos = waypoints[waypoints.length - 1];

    // Determine dogleg direction from max lateral waypoint deviation
    let maxDev = 0;
    for (const [wx] of waypoints) {
      if (Math.abs(wx) > Math.abs(maxDev)) maxDev = wx;
    }
    const doglegDir = maxDev > 12 ? "right" : maxDev < -12 ? "left" : "straight";

    // Match nearest OSM green polygon for realistic greenRadius
    let greenRadius = cfg.defaultGreenRadius || 12;
    let bestGreenDist = 35;
    for (const gw of greenWays) {
      const pts = gw.geometry.map((p) => toLocalXZ(p.lat, p.lon));
      const [cx, cz] = polyCentroid(pts);
      const d = Math.hypot(cx - greenPos[0], cz - greenPos[1]);
      if (d < bestGreenDist) {
        bestGreenDist = d;
        const area = polyArea(pts);
        const effR = Math.sqrt(area / Math.PI);
        if (effR >= 6 && effR <= 30) {
          greenRadius = round1(clamp(effR * 0.85, 9.5, 17.0));
        }
      }
    }

    // Match nearest OSM fairway polygon for realistic fairwayWidth
    let fairwayWidth = cfg.defaultFairwayWidth || 26;
    const midWp = waypoints[Math.floor(waypoints.length / 2)];
    for (const fw of fairwayWays) {
      const pts = fw.geometry.map((p) => toLocalXZ(p.lat, p.lon));
      const ell = orientedEllipse(pts);
      const d = distToPolyline(ell.x, ell.z, waypoints).dist;
      if (d < 28) {
        const narrowAxis = Math.min(ell.rx, ell.rz) * 2;
        if (narrowAxis >= 16 && narrowAxis <= 55) {
          fairwayWidth = Math.round(clamp(narrowAxis * 0.9, 20, 38));
          break;
        }
      }
    }

    // Project real OSM bunkers near this hole
    const candidateBunkers = [];
    for (const bw of bunkerWays) {
      const pts = bw.geometry.map((p) => toLocalXZ(p.lat, p.lon));
      const ell = orientedEllipse(pts);
      // Must be within hole Z span (-green + 25m behind, +15m behind tee)
      if (ell.z > 10 || ell.z < greenPos[1] - 28) continue;
      const cl = distToPolyline(ell.x, ell.z, waypoints);
      if (cl.dist > 52) continue;
      // Keep clear of tee box and exact pin
      if (Math.hypot(ell.x, ell.z) < 16) continue;
      if (Math.hypot(ell.x - greenPos[0], ell.z - greenPos[1]) < greenRadius * 0.72) continue;
      candidateBunkers.push({
        dist: cl.dist,
        spec: {
          x: round1(ell.x),
          z: round1(ell.z),
          rx: round1(clamp(ell.rx, 2.6, 10.5)),
          rz: round1(clamp(ell.rz, 2.4, 10.5)),
          rot: round2(ell.rot),
        },
      });
    }
    candidateBunkers.sort((a, b) => a.dist - b.dist);
    const bunkers = candidateBunkers.slice(0, 12).map((b) => b.spec);
    totalBunkersUsed += bunkers.length;

    // Project real OSM water hazards near this hole
    const waterHazards = [];
    for (const ww of waterWays) {
      const pts = ww.geometry.map((p) => toLocalXZ(p.lat, p.lon));
      const ell = orientedEllipse(pts);
      if (ell.z > 25 || ell.z < greenPos[1] - 50) continue;
      const cl = distToPolyline(ell.x, ell.z, waypoints);
      if (cl.dist > 85) continue;
      // Avoid carving out the tee or green itself
      if (Math.hypot(ell.x, ell.z) < 18) continue;
      if (Math.hypot(ell.x - greenPos[0], ell.z - greenPos[1]) < greenRadius + 6) continue;
      waterHazards.push({
        x: round1(ell.x),
        z: round1(ell.z),
        rx: round1(clamp(ell.rx, 5, 45)),
        rz: round1(clamp(ell.rz, 4, 45)),
        rot: round2(ell.rot),
        kind: Math.max(ell.rx, ell.rz) > Math.min(ell.rx, ell.rz) * 2.4 ? "stream" : "pond",
      });
    }

    // Coastal ocean bay water along iconic ocean-hugging holes (e.g. Pebble Beach #4-#10, #17-#18)
    const oceanSide = cfg.oceanHoles?.[holeNumber] || null;
    if (oceanSide) {
      const sideSign = oceanSide === "right" ? 1 : -1;
      const bayCenterZ = round1(greenPos[1] * 0.55);
      const bayHalfLen = round1(Math.max(55, Math.abs(greenPos[1]) * 0.58));
      waterHazards.push({
        x: round1(sideSign * (fairwayWidth * 0.5 + 48)),
        z: bayCenterZ,
        rx: 38,
        rz: bayHalfLen,
        rot: 0,
        kind: "bay",
      });
    }
    totalWaterUsed += waterHazards.length;

    // Real DEM elevation -> local playable height above waterLevel
    const eIdx = holeElevIndices[idx];
    const rawTeeE = elevations[eIdx];
    const rawMidE = elevations[eIdx + 1];
    const rawGreenE = elevations[eIdx + 2];
    const rawBehindE = elevations[eIdx + 3];

    const baseLift = oceanSide ? 4.5 : 2.8;
    const localMin = Math.min(rawTeeE, rawMidE, rawGreenE);
    const teeElevation = round1(clamp(baseLift + (rawTeeE - localMin) * 0.75, 2.2, 22.0));
    const greenElevation = round1(clamp(baseLift + (rawGreenE - localMin) * 0.75, 2.2, 22.0));
    const elevDelta = round1(rawGreenE - rawTeeE);
    const relief = Math.max(Math.abs(rawGreenE - rawTeeE), Math.abs(rawBehindE - rawGreenE));
    const hillAmplitude = round1(clamp(cfg.style === "links" ? 4.5 + relief * 0.35 : 7.5 + relief * 0.55, 4.5, 18.0));

    // Framing backdrop mound behind green if DEM shows rising terrain (or gentle links dunes)
    const mounds = [];
    const behindRise = rawBehindE - rawGreenE;
    if (behindRise > 2.5) {
      mounds.push({
        x: round1(greenPos[0]),
        z: round1(greenPos[1] - 68),
        radius: 64,
        height: round1(clamp(8 + behindRise * 0.8, 10, 26)),
      });
    } else if (cfg.style === "links") {
      // Subtle Scottish links dunes flanking the outer corridor
      mounds.push({
        x: round1(midWp[0] - 58),
        z: round1(midWp[1]),
        radius: 42,
        height: 6.5,
      });
      mounds.push({
        x: round1(midWp[0] + 58),
        z: round1(midWp[1] - 25),
        radius: 44,
        height: 7.0,
      });
    }

    const [nameEn, nameSv] = cfg.holeNames?.[holeNumber] || [
      hw.tags?.name || `Hole ${holeNumber}`,
      hw.tags?.name || `Hål ${holeNumber}`,
    ];
    const { tipSv, tipEn } = buildHoleTips(
      holeNumber,
      par,
      distanceM,
      elevDelta,
      bunkers.length,
      waterHazards.length > 0,
      oceanSide,
      doglegDir,
    );

    const holeSpec = {
      holeNumber,
      par,
      distanceM,
      nameSv,
      nameEn,
      tipSv,
      tipEn,
      teePos,
      greenPos,
      greenRadius,
      fairwayWidth,
      waypoints,
      teeElevation,
      greenElevation,
      hillAmplitude,
      waterLevel: oceanSide ? -1.4 : -0.8,
      ...(oceanSide ? { coastal: true } : {}),
      bunkers,
      waterHazards,
      ...(mounds.length > 0 ? { mounds } : {}),
      features: [],
    };

    golfHoles.push(holeSpec);
    totalPar += par;
    totalDistanceM += distanceM;
  }

  const meta = {
    id: cfg.id,
    nameEn: cfg.nameEn,
    nameSv: cfg.nameSv,
    locationEn: cfg.locationEn || "",
    locationSv: cfg.locationSv || "",
    osmSource: cfg.bbox ? `bbox:${cfg.bbox}` : `${cfg.osmType}/${cfg.osmId}`,
    elevationSource: "Open-Meteo Elevation API (Copernicus DEM)",
    importedAt: new Date().toISOString().slice(0, 10),
    holeCount: golfHoles.length,
    totalPar,
    totalDistanceM,
    bunkerCount: totalBunkersUsed,
    waterHazardCount: totalWaterUsed,
    minElevationM: round1(minCourseElev),
  };

  const outPath = path.resolve(REPO_ROOT, cfg.outFile);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const tsSource = `// AUTO-GENERATED by scripts/import-osm-course.mjs — DO NOT HAND-EDIT
// Course geometry © OpenStreetMap contributors (ODbL) · Source: ${meta.osmSource}
// Elevation data: ${meta.elevationSource} · Imported: ${meta.importedAt}

import type { GolfHoleSpec } from "../courseTypes";

export type RealCourseSourceMeta = {
  id: string;
  nameEn: string;
  nameSv: string;
  locationEn: string;
  locationSv: string;
  osmSource: string;
  elevationSource: string;
  importedAt: string;
  holeCount: number;
  totalPar: number;
  totalDistanceM: number;
  bunkerCount: number;
  waterHazardCount: number;
  minElevationM: number;
};

export const ${cfg.metaExportName}: RealCourseSourceMeta = ${JSON.stringify(meta, null, 2)};

export const ${cfg.exportName}: GolfHoleSpec[] = ${JSON.stringify(golfHoles, null, 2)};
`;

  fs.writeFileSync(outPath, tsSource, "utf8");
  console.log(`[import-osm-course] Wrote ${cfg.outFile}`);
  console.log(`  -> ${meta.holeCount} holes, Par ${meta.totalPar}, ${meta.totalDistanceM} m total, ${meta.bunkerCount} bunkers, ${meta.waterHazardCount} water hazards`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.preset) {
    const preset = PRESETS[args.preset];
    if (!preset) {
      console.error(`Unknown preset "${args.preset}". Available: ${Object.keys(PRESETS).join(", ")}`);
      process.exit(1);
    }
    await importCourse(preset);
    return;
  }
  if (!args.id || (!args["osm-rel"] && !args["osm-way"] && !args.bbox)) {
    console.log("Usage:");
    console.log("  node scripts/import-osm-course.mjs --preset pebble-beach");
    console.log("  node scripts/import-osm-course.mjs --preset st-andrews");
    console.log("  node scripts/import-osm-course.mjs --id my-course --osm-rel 12345 --name-en 'My Course' --name-sv 'Min Bana'");
    process.exit(1);
  }
  const camel = args.id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const upper = args.id.replace(/-/g, "_").toUpperCase();
  await importCourse({
    id: args.id,
    exportName: `${upper}_HOLES`,
    metaExportName: `${upper}_META`,
    outFile: args.out || `src/modes/fantasy/course/realCourses/${camel}.ts`,
    osmType: args["osm-rel"] ? "rel" : "way",
    osmId: Number(args["osm-rel"] || args["osm-way"]),
    bbox: args.bbox || null,
    nameEn: args["name-en"] || args.id,
    nameSv: args["name-sv"] || args["name-en"] || args.id,
    locationEn: args["location-en"] || "",
    locationSv: args["location-sv"] || "",
    style: args.style || "parkland",
    defaultFairwayWidth: Number(args["fairway-width"] || 26),
    defaultGreenRadius: Number(args["green-radius"] || 12),
    oceanHoles: {},
    holeNames: {},
  });
}

main().catch((err) => {
  console.error("[import-osm-course] ERROR:", err);
  process.exit(1);
});

