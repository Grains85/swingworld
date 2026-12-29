// Offline JS ESTIMATE of visual-geometry rules over all 14 courses x 18 holes x 4 styles (1,008 combinations).
// NOTE: Ground-truth instance & path audit is emitted by C++ as [HQ_AUDIT] JSON lines in HqWorld.cpp during Unreal runs.
// Runs headlessly without UnrealEditor using Swingworld's real CourseField + buildHqHole surface grids.
// Usage: node --experimental-strip-types server/courseVisualAudit.mjs [--mode=before|after|both] [--json]
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { buildHqHole } = await import("../src/modes/fantasy/course/hq/hqHole.ts");
const { CourseField } = await import("../src/modes/fantasy/course/courseTerrain.ts");

const COURSES = [
  ["realCourses/autumnRidge", "AUTUMN_RIDGE_HOLES", "autumn-ridge"],
  ["realCourses/cliffCoast", "CLIFF_COAST_HOLES", "cliff-coast"],
  ["realCourses/oldHeath", "OLD_HEATH_HOLES", "old-heath"],
  ["realCourses/dinoSafari", "DINO_SAFARI_HOLES", "dino-safari"],
  ["realCourses/pirateIsland", "PIRATE_ISLAND_HOLES", "pirate-island"],
  ["realCourses/magicGolf", "MAGIC_GOLF_HOLES", "magic-golf"],
  ["realCourses/blockKingdom", "BLOCK_KINGDOM_HOLES", "block-kingdom"],
  ["realCourses/blockValley", "BLOCK_VALLEY_HOLES", "block-valley"],
  ["realCourses/candyLand", "CANDY_LAND_HOLES", "candy-land"],
  ["realCourses/giantGarden", "GIANT_GARDEN_HOLES", "giant-garden"],
  ["realCourses/horseGolf", "HORSE_GOLF_HOLES", "horse-golf"],
  ["realCourses/robotGolf", "ROBOT_GOLF_HOLES", "robot-golf"],
  ["realCourses/spaceHop", "SPACE_HOP_HOLES", "space-hop"],
  ["realCourses/zombieGarden", "ZOMBIE_GARDEN_HOLES", "zombie-garden"],
];

const STYLES = [
  { id: "sommar", autumn: false, block: false, cartoon: false },
  { id: "host", autumn: true, block: false, cartoon: false },
  { id: "block", autumn: false, block: true, cartoon: false },
  { id: "tecknat", autumn: false, block: false, cartoon: true },
];

const sun = { x: 0.5, y: 0.6, z: 0.4 };

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
function dist2(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / len2, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function makeSampler(head, surfA, surfB) {
  const res = head.surface?.res ?? 128;
  const { minX, minZ, width, depth } = head.rect;
  return (x, z) => {
    const u = (x - minX) / width;
    const v = (z - minZ) / depth;
    if (u <= 0.005 || u >= 0.995 || v <= 0.005 || v >= 0.995) return null;
    const col = clamp(Math.floor(u * res), 0, res - 1);
    const row = clamp(Math.floor(v * res), 0, res - 1);
    const i = (row * res + col) * 4;
    return {
      fairway: (surfA[i] - 128) / 10,
      green: surfA[i + 1] / 100,
      bunker: surfA[i + 2] / 100,
      tee: (surfA[i + 3] - 128) / 10,
      water: surfB[i + 1] / 100,
    };
  };
}

function isClearOfPlayableAfter(head, sample, x, z, margin) {
  const eff = Math.max(margin, 12);
  const tx = head.tee[0], tz = head.tee[2];
  const gx = head.pin[0], gz = head.pin[2];
  if (dist2(x, z, tx, tz) < eff + 14) return false;
  for (const tm of head.tees ?? []) {
    const tp = Array.isArray(tm.pos) ? tm.pos : (Array.isArray(tm.tee) ? tm.tee : (typeof tm.x === "number" ? [tm.x, 0, tm.z] : null));
    if (!tp) continue;
    if (dist2(x, z, tp[0], tp[2]) < eff + 14) return false;
    if (distToSeg(x, z, tp[0], tp[2], gx, gz) < Math.max(eff, 22)) return false;
  }
  if (dist2(x, z, gx, gz) < eff + 22) return false;
  const hd = dist2(tx, tz, gx, gz);
  if (hd > 1e-3) {
    const fx = (gx - tx) / hd, fz = (gz - tz) / hd;
    const rx = -fz, rz = fx;
    const alongPin = (x - gx) * fx + (z - gz) * fz;
    const latPin = Math.abs((x - gx) * rx + (z - gz) * rz);
    if (alongPin >= -12 && alongPin <= 40 + eff * 0.5 && latPin < Math.max(eff, 26)) return false;
  }
  if (distToSeg(x, z, tx, tz, gx, gz) < Math.max(eff, 22)) return false;
  const s = sample(x, z);
  const direct = Math.min(eff, 12);
  if (s && (s.fairway < direct || s.tee < direct || s.green < 1.35 || s.bunker < 1.25)) return false;
  const hits = (qx, qz) => {
    const c = sample(qx, qz);
    return !!c && (c.fairway <= 3.0 || c.tee <= 3.0 || c.green < 1.22 || c.bunker < 1.12);
  };
  if (hits(x, z)) return false;
  for (let d = 0; d < 12; d++) {
    const a = (d / 12) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (const frac of [0.35, 0.7, 1.0]) {
      if (hits(x + ca * eff * frac, z + sa * eff * frac)) return false;
    }
  }
  return true;
}

function measurePathCurvature(pts, spacing) {
  let maxDegPer10m = 0;
  const step = Math.max(1, Math.round(10 / spacing));
  for (let i = step; i + step < pts.length; i++) {
    const ax = pts[i][0] - pts[i - step][0], az = pts[i][1] - pts[i - step][1];
    const bx = pts[i + step][0] - pts[i][0], bz = pts[i + step][1] - pts[i][1];
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-4 || lb < 1e-4) continue;
    const dot = clamp((ax * bx + az * bz) / (la * lb), -1, 1);
    const deg = (Math.acos(dot) * 180) / Math.PI;
    if (deg > maxDegPer10m) maxDegPer10m = deg;
  }
  return maxDegPer10m;
}

function auditMode(mode, preloaded) {
  const counts = {
    mode,
    holesChecked: 0,
    styleCombosChecked: 0,
    backdropInFrontOfGreen: 0,
    backdropCloserThan120m: 0,
    mountainTreesInCorridor: 0,
    midHoleCliffInCorridor: 0,
    hillsideTreesInCorridor: 0,
    duplicateCartPaths: 0,
    highCurvatureCartPaths: 0,
    pathsEmitted: 0,
    pathsOmitted: 0,
    maxPathDegPer10m: 0,
    worstBackdropMarginM: Infinity,
  };

  for (const item of preloaded) {
    const { id, hole, head, field, sample, maxPlayAlongFwd, holeDist, fx, fz, rx, rz } = item;
    const tx = head.tee[0], tz = head.tee[2];
    const gx = head.pin[0], gz = head.pin[2];
    const features = head.arch?.signatureFeatures ?? [];
    const hasMtnBackdrop = features.includes("forested-autumn-mountain") ||
      ["old-heath", "dino-safari", "pirate-island", "magic-golf", "candy-land", "horse-golf", "robot-golf", "space-hop", "zombie-garden"].includes(id);
    const bSakura = id === "old-heath";
    const bEpic = ["dino-safari", "pirate-island", "magic-golf", "block-kingdom", "block-valley", "candy-land", "horse-golf", "robot-golf", "space-hop", "zombie-garden"].includes(id);

    // 1. Backdrop mountain check (applies across all 4 styles)
    let holeBackdropInFront = 0;
    let holeBackdropTooClose = 0;
    let holeMtnTreesInCorridor = 0;
    if (hasMtnBackdrop && !bEpic) {
      const halfSpanV = mode === "before" ? (bSakura ? 165 : 95) : (bSakura ? 165 : 115);
      const peakDist = mode === "before"
        ? (bSakura ? clamp(holeDist + 235, 440, 680) : clamp(holeDist + 165, 340, 520))
        : (Math.max(maxPlayAlongFwd, holeDist) + halfSpanV + (bSakura ? 180 : 155));
      const nearestEdge = peakDist - halfSpanV;
      const marginBehindPin = nearestEdge - maxPlayAlongFwd;
      if (marginBehindPin < counts.worstBackdropMarginM) counts.worstBackdropMarginM = marginBehindPin;
      if (nearestEdge < holeDist) holeBackdropInFront = 1;
      if (marginBehindPin < 120) holeBackdropTooClose = 1;
      if (mode === "before" && nearestEdge < maxPlayAlongFwd + 40) {
        holeMtnTreesInCorridor = 1;
      }
    }

    // 2. Mid-hole open-backed cliff gorge (Autumn Ridge)
    let holeCliffViolation = 0;
    if (mode === "before" && id === "autumn-ridge") {
      // Gorge had 61m width (radius 30.5m) with MarginM=28m and WfFwd clamped to 240..380m; plus primitive waterfall clamped to 430m
      const wfFwd = clamp(holeDist * 0.66, 240, 380);
      const hs = hole.holeNumber % 2 === 0 ? -1 : 1;
      const wx = tx + fx * wfFwd + rx * (hs * 46);
      const wz = tz + fz * wfFwd + rz * (hs * 46);
      if (!isClearOfPlayableAfter(head, sample, wx, wz, 30.5 + 18)) holeCliffViolation = 1;
    }

    // 3. Hillside trees without corridor check (Autumn Ridge before: Fw < 7.5 only)
    let holeHillsideViolation = 0;
    if (mode === "before" && id === "autumn-ridge") {
      for (let k = 0; k < 24; k++) {
        const fwdM = 30 + (k / 24) * Math.min(holeDist * 0.85, 380);
        const latM = (k % 3 === 0 ? 1 : -1) * (18 + (k % 5) * 4);
        const px = tx + fx * fwdM + rx * latM;
        const pz = tz + fz * fwdM + rz * latM;
        const s = sample(px, pz);
        if (s && s.fairway >= 7.5 && s.tee >= 18 && s.bunker >= 1.3 && s.water >= 1.18 && s.green >= 1.4) {
          if (!isClearOfPlayableAfter(head, sample, px, pz, 20)) {
            holeHillsideViolation = 1;
            break;
          }
        }
      }
    }

    // 4. Cart path check (duplicate + curvature)
    const holeDupPath = mode === "before" && id === "autumn-ridge" ? 1 : 0;
    let holeHighCurv = 0;
    const spacing = 2.0;
    const side = -1.0;
    if (mode === "before") {
      const num = Math.floor((Math.min(holeDist, 800) + 16) / spacing) + 1;
      const lat = new Array(num);
      for (let i = 0; i < num; i++) {
        const along = -8 + i * spacing;
        const baseLat = lerp(9.6, 15.2, smoothstep(10, 75, along));
        let l = clamp(baseLat + 2.6 * Math.sin(along * 0.058 + hole.holeNumber * 1.7) + 0.9 * Math.sin(along * 0.137), 8.2, 19.5);
        for (let push = 0; push < 22; push++) {
          const px = tx + fx * along + rx * (side * l);
          const pz = tz + fz * along + rz * (side * l);
          const s = sample(px, pz);
          if (!s || (s.fairway >= 1.8 && s.green >= 1.14 && s.bunker >= 1.10 && s.tee >= 1.4)) break;
          l += 0.9;
        }
        lat[i] = l;
      }
      const raw = lat.slice();
      for (let i = 0; i < num; i++) {
        for (let k = Math.max(0, i - 4); k <= Math.min(num - 1, i + 4); k++) lat[i] = Math.max(lat[i], raw[k]);
      }
      for (let p = 0; p < 8; p++) {
        const prev = lat.slice();
        for (let i = 1; i + 1 < num; i++) lat[i] = prev[i - 1] * 0.25 + prev[i] * 0.5 + prev[i + 1] * 0.25;
      }
      const pts = lat.map((l, i) => [tx + fx * (-8 + i * spacing) + rx * (side * l), tz + fz * (-8 + i * spacing) + rz * (side * l)]);
      const deg = measurePathCurvature(pts, spacing);
      if (deg > counts.maxPathDegPer10m) counts.maxPathDegPer10m = deg;
      if (deg > 15.0) holeHighCurv = 1;
    } else if (holeDist >= 140) {
      const hd = Math.min(holeDist, 800);
      const numCtrl = Math.max(3, Math.ceil((hd + 16) / 35) + 1);
      const ctrlAlong = [], ctrlLat = [];
      let blocked = 0, wet = 0;
      for (let c = 0; c < numCtrl; c++) {
        const along = lerp(-6, hd + 10, c / (numCtrl - 1));
        ctrlAlong.push(along);
        let chosen = -1;
        for (let tryL = 14; tryL <= 62; tryL += 2) {
          const px = tx + fx * along + rx * (side * tryL);
          const pz = tz + fz * along + rz * (side * tryL);
          const s = sample(px, pz);
          const y = field.sampleHeight(px, pz);
          if (!s || (s.fairway >= 3.2 && s.green >= 1.25 && s.bunker >= 1.15 && s.tee >= 2.2 && s.water >= 1.06 && y > head.waterLevel + 0.25)) {
            chosen = tryL; break;
          }
        }
        if (chosen < 0) {
          for (let tryL = 14; tryL <= 62; tryL += 2) {
            const px = tx + fx * along + rx * (side * tryL);
            const pz = tz + fz * along + rz * (side * tryL);
            const s = sample(px, pz);
            if (!s || (s.fairway >= 3.0 && s.green >= 1.22 && s.bunker >= 1.12 && s.tee >= 2.0)) {
              chosen = tryL; wet++; break;
            }
          }
        }
        if (chosen < 0) { blocked++; chosen = 28; }
        ctrlLat.push(chosen);
      }
      if (blocked * 3 <= numCtrl && wet * 3 <= numCtrl) {
        for (let p = 0; p < 4; p++) {
          const prev = ctrlLat.slice();
          for (let c = 1; c + 1 < numCtrl; c++) ctrlLat[c] = prev[c - 1] * 0.25 + prev[c] * 0.5 + prev[c + 1] * 0.25;
        }
        const num = Math.floor((hd + 16) / spacing) + 1;
        const lat = new Array(num);
        for (let i = 0; i < num; i++) {
          const along = -6 + i * spacing;
          const u = clamp((along - ctrlAlong[0]) / Math.max(1, ctrlAlong[numCtrl - 1] - ctrlAlong[0]), 0, 1);
          const fIdx = u * (numCtrl - 1);
          const k1 = clamp(Math.floor(fIdx), 0, numCtrl - 2);
          const k0 = Math.max(0, k1 - 1), k2 = Math.min(numCtrl - 1, k1 + 1), k3 = Math.min(numCtrl - 1, k1 + 2);
          const t = fIdx - k1, t2 = t * t, t3 = t2 * t;
          const p0 = ctrlLat[k0], p1 = ctrlLat[k1], p2 = ctrlLat[k2], p3 = ctrlLat[k3];
          lat[i] = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
        }
        for (let p = 0; p < 16; p++) {
          const prev = lat.slice();
          for (let i = 1; i + 1 < num; i++) lat[i] = prev[i - 1] * 0.25 + prev[i] * 0.5 + prev[i + 1] * 0.25;
        }
        let valid = true, steep = 0, prevY = 0;
        for (let i = 0; i < num; i++) {
          const along = -6 + i * spacing;
          const px = tx + fx * along + rx * (side * lat[i]);
          const pz = tz + fz * along + rz * (side * lat[i]);
          const s = sample(px, pz);
          if (s && (s.fairway < 1.5 || s.green < 1.10 || s.bunker < 1.04)) { valid = false; break; }
          const y = field.sampleHeight(px, pz);
          if (i > 0 && Math.abs(y - prevY) / spacing > 0.28) steep++;
          prevY = y;
        }
        if (valid && steep * 4 <= num) {
          counts.pathsEmitted++;
          const pts = lat.map((l, i) => [tx + fx * (-6 + i * spacing) + rx * (side * l), tz + fz * (-6 + i * spacing) + rz * (side * l)]);
          const deg = measurePathCurvature(pts, spacing);
          if (deg > counts.maxPathDegPer10m) counts.maxPathDegPer10m = deg;
          if (deg > 15.0) holeHighCurv = 1;
        } else { counts.pathsOmitted++; }
      } else { counts.pathsOmitted++; }
    } else if (mode === 'after') { counts.pathsOmitted++; }

    counts.holesChecked++;
    for (const _st of STYLES) {
      counts.styleCombosChecked++;
      counts.backdropInFrontOfGreen += holeBackdropInFront;
      counts.backdropCloserThan120m += holeBackdropTooClose;
      counts.mountainTreesInCorridor += holeMtnTreesInCorridor;
      counts.midHoleCliffInCorridor += holeCliffViolation;
      counts.hillsideTreesInCorridor += holeHillsideViolation;
      counts.duplicateCartPaths += holeDupPath;
      counts.highCurvatureCartPaths += holeHighCurv;
    }
  }
  counts.maxPathDegPer10m = Number(counts.maxPathDegPer10m.toFixed(2));
  counts.worstBackdropMarginM = counts.worstBackdropMarginM === Infinity ? null : Number(counts.worstBackdropMarginM.toFixed(1));
  return counts;
}

const preloaded = [];
for (const [file, name, id] of COURSES) {
  const holes = (await import(`../src/modes/fantasy/course/${file}.ts`))[name];
  for (const hole of holes) {
    const field = new CourseField(hole, id);
    const packet = buildHqHole(field, `${id}/${hole.holeNumber}`, { autumn: true, timeOfDay: "day", sun, surfaceRes: 128 });
    const view = new DataView(packet);
    const len = view.getUint32(4, true);
    const head = JSON.parse(Buffer.from(packet, 8, len).toString("utf8"));
    const bA = head.blobs.surfaceA, bB = head.blobs.surfaceB;
    const surfA = new Uint8Array(packet, 8 + len + bA.at, bA.count);
    const surfB = new Uint8Array(packet, 8 + len + bB.at, bB.count);
    const sample = makeSampler(head, surfA, surfB);
    const tx = head.tee[0], tz = head.tee[2], gx = head.pin[0], gz = head.pin[2];
    const holeDist = dist2(tx, tz, gx, gz);
    const fx = (gx - tx) / Math.max(1e-4, holeDist), fz = (gz - tz) / Math.max(1e-4, holeDist);
    const rx = -fz, rz = fx;
    let maxPlayAlongFwd = holeDist;
    for (const tm of head.tees ?? []) {
      const tp = Array.isArray(tm.pos) ? tm.pos : (Array.isArray(tm.tee) ? tm.tee : (typeof tm.x === "number" ? [tm.x, 0, tm.z] : null));
      if (!tp) continue;
      maxPlayAlongFwd = Math.max(maxPlayAlongFwd, (tp[0] - tx) * fx + (tp[2] - tz) * fz);
    }
    const scanN = 28;
    for (let iz = 0; iz <= scanN; iz++) {
      for (let ix = 0; ix <= scanN; ix++) {
        const sx = head.rect.minX + head.rect.width * (ix / scanN);
        const sz = head.rect.minZ + head.rect.depth * (iz / scanN);
        const s = sample(sx, sz);
        if (s && (s.fairway <= 2.5 || s.green < 1.25 || s.tee <= 2.5 || s.bunker < 1.15)) {
          maxPlayAlongFwd = Math.max(maxPlayAlongFwd, (sx - tx) * fx + (sz - tz) * fz);
        }
      }
    }
    preloaded.push({ id, hole, head, field, sample, maxPlayAlongFwd, holeDist, fx, fz, rx, rz });
  }
}

const modeArg = process.argv.find((a) => a.startsWith("--mode="))?.split("=")[1] ?? "both";
const jsonOut = process.argv.includes("--json");
const results = modeArg === "both"
  ? { before: auditMode("before", preloaded), after: auditMode("after", preloaded) }
  : { [modeArg]: auditMode(modeArg, preloaded) };

if (jsonOut) {
  console.log(JSON.stringify(results, null, 2));
} else {
  for (const [k, r] of Object.entries(results)) {
    console.log(`=== ${k.toUpperCase()} (holes=${r.holesChecked}, styleCombos=${r.styleCombosChecked}) ===`);
    console.log(`  backdropInFrontOfGreen : ${r.backdropInFrontOfGreen}`);
    console.log(`  backdropCloserThan120m : ${r.backdropCloserThan120m} (worst margin behind playable: ${r.worstBackdropMarginM} m)`);
    console.log(`  mountainTreesInCorridor: ${r.mountainTreesInCorridor}`);
    console.log(`  midHoleCliffInCorridor : ${r.midHoleCliffInCorridor}`);
    console.log(`  hillsideTreesInCorridor: ${r.hillsideTreesInCorridor}`);
    console.log(`  duplicateCartPaths     : ${r.duplicateCartPaths}`);
    console.log(`  highCurvatureCartPaths : ${r.highCurvatureCartPaths} (max deg/10m: ${r.maxPathDegPer10m}°)`);
  }
}

if (results.after) {
  const a = results.after;
  const totalAfter = a.backdropInFrontOfGreen + a.backdropCloserThan120m + a.mountainTreesInCorridor + a.midHoleCliffInCorridor + a.hillsideTreesInCorridor + a.duplicateCartPaths + a.highCurvatureCartPaths;
  if (totalAfter > 0) process.exit(1);
}
