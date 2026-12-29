// Hole flyover (key O): the camera path sampled every frame at 60 fps on every hole of every course,
// from the back tee and from the forward tees. Run: node server/flyoverTest.mjs [--verbose]
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
registerHooks({ resolve(id, context, next) { return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context); } });
const R = process.cwd() + "/";
const { CourseField } = await import(R + "src/modes/fantasy/course/courseTerrain.ts");
const { teeSpot } = await import(R + "src/modes/fantasy/course/courseTees.ts");
const FP = await import(R + "src/modes/fantasy/course/flyoverPath.ts");
const PM = await import(R + "src/modes/fantasy/course/pinMarker.ts");
const { planTrees } = await import(R + "src/modes/fantasy/course/treePlan.ts");
const { placeSetPieces } = await import(R + "src/modes/fantasy/course/holeSetPieces.ts");

const COURSES = {
  "autumn-ridge": ["AutumnRidgeMode", "AUTUMN_RIDGE_HOLES"],
  "magic-golf": ["MagicGolfMode", "MAGIC_GOLF_HOLES"],
  "dino-safari": ["DinoSafariMode", "DINO_SAFARI_HOLES"],
  "pirate-island": ["PirateIslandMode", "PIRATE_ISLAND_HOLES"],
  "horse-golf": ["HorseGolfMode", "HORSE_GOLF_HOLES"],
  "zombie-garden": ["ZombieGardenMode", "ZOMBIE_GARDEN_HOLES"],
  "robot-golf": ["RobotGolfMode", "ROBOT_GOLF_HOLES"],
  "cliff-coast": ["CliffCoastMode", "CLIFF_COAST_HOLES"],
  "old-heath": ["OldHeathMode", "OLD_HEATH_HOLES"],
  "space-hop": ["SpaceHopMode", "SPACE_HOP_HOLES"],
  "candy-land": ["CandyLandMode", "CANDY_LAND_HOLES"],
  "giant-garden": ["GiantGardenMode", "GIANT_GARDEN_HOLES"],
  "block-valley": ["BlockValleyMode", "BLOCK_VALLEY_HOLES"],
  "block-kingdom": ["BlockKingdomMode", "BLOCK_KINGDOM_HOLES"],
};
const FPS = 60, DT = 1 / FPS;
const ASPECTS = [16 / 9, 16 / 10];
const verbose = process.argv.includes("--verbose");

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const P = (p) => [p.px, p.py, p.pz];
const L = (p) => [p.lx, p.ly, p.lz];
const dir = (p) => norm(sub(L(p), P(p)));
const ang = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * 180 / Math.PI;
const poseDiff = (a, b) => Math.max(...["px", "py", "pz", "lx", "ly", "lz", "fov"].map((k) => Math.abs(a[k] - b[k])));

/** Is the pin card's anchor (2.65 m over the cup) inside the picture, with a margin? Returns the worst normalised offset. */
function pinScreen(pose, pin, aspect) {
  const f = dir(pose);
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const v = sub(pin, P(pose));
  const z = dot(v, f);
  if (z <= 0.5) return { inside: false, off: 99, behind: true };
  const tv = Math.tan((pose.fov * Math.PI) / 360);
  const nx = dot(v, r) / (z * tv * aspect);
  const ny = dot(v, u) / (z * tv);
  // card hangs above the anchor: allow the anchor down to -0.85, and up to 0.55 (card above it)
  const inside = Math.abs(nx) <= 0.86 && ny <= 0.55 && ny >= -0.86;
  return { inside, off: Math.max(Math.abs(nx) / 0.86, ny > 0 ? ny / 0.55 : -ny / 0.86), behind: false };
}

function teeView(field, spot) {
  const [pinX, pinZ] = field.pinPos;
  const dx = pinX - spot.x, dz = pinZ - spot.z;
  const d = Math.hypot(dx, dz) || 1;
  const dirX = dx / d, dirZ = dz / d;
  const back = 6.2;
  const camX = spot.x - dirX * back, camZ = spot.z - dirZ * back;
  const ballY = field.sampleHeight(spot.x, spot.z) + 0.16;
  const groundAtCam = Math.max(field.waterLevel, field.sampleHeight(camX, camZ));
  const camY = Math.max(ballY + 3.55, groundAtCam + 1.5);
  const lookDist = Math.min(68, Math.max(16, d * 0.38));
  const lookX = spot.x + dirX * lookDist, lookZ = spot.z + dirZ * lookDist;
  const pitch = Math.atan2(camY - ballY, back);
  const sight = camY - (back + lookDist) * Math.tan(pitch - 0.285);
  return { px: camX, py: camY, pz: camZ, lx: lookX, ly: sight, lz: lookZ, fov: 50 };
}

function obstaclesOf(field) {
  const out = [];
  try {
    const plan = planTrees(field);
    for (const t of [...plan.trees, ...plan.strategicTrees]) out.push({ x: t.x, z: t.z, y: t.y, h: t.height, r: t.crownRadius * (t.slim ?? 1), kind: "tree" });
  } catch (e) { /* no plan */ }
  try {
    const sp = placeSetPieces(field);
    for (const p of sp.pillars) out.push({ x: p.x, z: p.z, y: p.y, h: p.height, r: p.radius, kind: "setpiece" });
  } catch (e) { /* none */ }
  return out;
}

const stats = {
  runs: 0, frames: 0,
  maxStep: 0, maxLookStepDeg: 0, maxSpeed: 0, maxAccel: 0, maxTurn: 0, maxTurnAccel: 0,
  minGround: Infinity, minObstacle: Infinity, obstacleHits: 0, groundHits: 0,
  endMismatch: 0, startMismatch: 0,
  pinOutFrames: 0, pinRunsOut: 0, pinOutCruise: 0,
  markerFrames: 0, markerOffscreenFrames: 0, markerBad: 0,
  skipOvershoot: 0, skipMaxOvershoot: 0,
  doglegMax: 0, doglegBad: 0,
  treeRuns: 0,
};
const worst = {};
const note = (k, v, where) => { if (!worst[k] || v > worst[k].v) worst[k] = { v, where }; };
const fails = [];
const viewAffected = new Set();

function sampleRun(st, untilDone = true) {
  const poses = [FP.flyoverPose(st)];
  poses.fades = [FP.flyoverFade(st)];
  let guard = 0;
  while (!st.done && guard++ < 60 * 60) {
    FP.advanceFlyover(st, DT);
    poses.push(FP.flyoverPose(st));
    poses.fades.push(FP.flyoverFade(st));
  }
  return poses;
}

// Normal flights restore the original forward limits; returns have separate transfer limits. Skip is a direct 0.6–0.8 s blend
// from the current pose and is checked separately for continuity and arrival.
const LIMIT = { speed: 58, accel: 36, turn: 35, speedReturn: 90, accelReturn: 60, turnReturn: 60 };

const obstacleIndexes = new WeakMap();
function nearbyObs(obs, x, z, reach) {
  let idx = obstacleIndexes.get(obs);
  if (!idx) {
    const cell = 24, map = new Map();
    let maxR = 0;
    for (const o of obs) {
      maxR = Math.max(maxR, o.r);
      const key = Math.floor(o.x / cell) + "," + Math.floor(o.z / cell);
      let list = map.get(key);
      if (!list) { list = []; map.set(key, list); }
      list.push(o);
    }
    idx = { cell, map, maxR };
    obstacleIndexes.set(obs, idx);
  }
  const { cell, map, maxR } = idx;
  const r = reach + maxR;
  const out = [];
  for (let ix = Math.floor((x - r) / cell); ix <= Math.floor((x + r) / cell); ix++)
    for (let iz = Math.floor((z - r) / cell); iz <= Math.floor((z + r) / cell); iz++) {
      const list = map.get(ix + "," + iz);
      if (list) for (const o of list) out.push(o);
    }
  return out;
}

// Adult and Kids layouts (Kids: collapsed Ball Data).
const MARKER_SCREENS = [[1280, 720], [1280, 800]].flatMap(([W, H]) => [false, true].map((kids) => ({
  W, H, kids,
  panels: [
    { l: 12, t: 12, r: 254, b: 106 },
    { l: W - 330, t: 12, r: W - 12, b: 60 },
    { l: W - 248, t: 64, r: W - 12, b: kids ? 98 : 400 },
    { l: W - 248, t: H - 290, r: W - 12, b: H - 12 },
    { l: 12, t: H - 122, r: 104, b: H - 12 },
    { l: 114, t: H - 100, r: W - 260, b: H - 8 },
  ],
})));

function checkMarker(pose, pin, where, offscreen) {
  const f = dir(pose), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  for (const sc of MARKER_SCREENS) {
    const { W, H } = sc;
    const tv = Math.tan((pose.fov * Math.PI) / 360), th = tv * W / H;
    const project = (pt) => {
      const v = sub(pt, P(pose)), z = dot(v, f);
      const d = Math.abs(z) < 1e-4 ? (z < 0 ? -1e-4 : 1e-4) : z;
      return { x: W / 2 + dot(v, r) / d / th * W / 2, y: H / 2 - dot(v, u) / d / tv * H / 2, behind: z <= 0 };
    };
    const top = project(pin);
    const base = project([pin[0], pin[1] - 2.65, pin[2]]);
    const distance = Math.hypot(pose.px - pin[0], pose.pz - pin[2]);
    const scale = H * PM.flyoverMarkerFraction(distance) / (62 + 22);
    const q0 = PM.placePinMarker({
      W: W / scale, H: H / scale, x: top.x / scale, y: top.y / scale, behind: top.behind,
      baseX: base.x / scale, baseY: base.y / scale, baseBehind: base.behind,
      cardW: 84, cardH: 62,
      panels: sc.panels.map((o) => ({ l: o.l / scale, t: o.t / scale, r: o.r / scale, b: o.b / scale })),
    });
    const q = { ...q0, l: q0.l * scale, t: q0.t * scale, w: q0.w * scale, h: q0.h * scale,
      cardL: q0.cardL * scale, cardT: q0.cardT * scale };
    stats.markerFrames++;
    if (offscreen) stats.markerOffscreenFrames++;
    const box = { l: q.l, t: q.t, r: q.l + q.w, b: q.t + q.h };
    const onScreen = [q.l, q.t, q.w, q.h, q.angle].every(Number.isFinite) &&
      box.l >= -0.01 && box.t >= -0.01 && box.r <= W + 0.01 && box.b <= H + 0.01;
    const clear = !sc.panels.some((o) => PM.overlaps(box, o));
    let arrowOk = true;
    const pinOut = (p) => p.behind || p.x < 0 || p.x > W || p.y < 0 || p.y > H;
    if (pinOut(top) && pinOut(base)) {
      const tx = (top.behind ? W - top.x : top.x) - (q.cardL + q.cardW / 2);
      const ty = (top.behind ? H - top.y : top.y) - (q.cardT + q.cardH / 2);
      arrowOk = q.mode === "arrow" && Math.cos(q.angle) * tx + Math.sin(q.angle) * ty > 0;
    }
    if (!onScreen || !clear || !arrowOk) {
      stats.markerBad++;
      if (stats.markerBad <= 20) fails.push(where + ": flag marker " + (!onScreen ? "off screen" : !clear ? "covers a HUD panel" : "points away from the pin"));
    }
  }
}

const waiting = new Map();
function analyse(poses, field, obs, pin, where, opts = {}, start0 = poses[0]) {
  const fades = poses.fades ?? poses.map(() => 0);
  stats.frames += poses.length;
  const speeds = [], turns = [];
  for (let i = 1; i < poses.length; i++) {
    const a = poses[i - 1], b = poses[i];
    const cut = fades[i] >= 0.99 && fades[i - 1] >= 0.99; // the cut happens behind a full fade
    const step = Math.hypot(b.px - a.px, b.py - a.py, b.pz - a.pz);
    const ls = ang(dir(a), dir(b));
    speeds.push(cut ? 0 : step / DT);
    turns.push(cut ? 0 : ls / DT);
    if (cut && step > 0.01) stats.fadeCuts = (stats.fadeCuts ?? 0) + 1;
    if (cut) continue;
    if (step > stats.maxStep) { stats.maxStep = step; }
    note("step", step, where + " f" + i);
    note("lookStep", ls, where + " f" + i);
    stats.maxLookStepDeg = Math.max(stats.maxLookStepDeg, ls);
  }
  for (let i = 1; i < speeds.length; i++) {
    const pa = poses[i - 1], pb = poses[i], pc = poses[i + 1];
    const acc = Math.hypot(pc.px - 2 * pb.px + pa.px, pc.py - 2 * pb.py + pa.py, pc.pz - 2 * pb.pz + pa.pz) / (DT * DT);
    if (!(Math.max(fades[i + 1], fades[i], fades[i - 1]) >= 0.99) && !opts.skip) {
      const limit = opts.returnFrom !== undefined && i + 1 >= opts.returnFrom - 1 ? LIMIT.accelReturn : LIMIT.accel;
      if (acc > limit) fails.push(`${where} f${i + 1}: acceleration ${acc.toFixed(1)} m/s^2`);
    }
    if (!(Math.max(fades[i + 1], fades[i], fades[i - 1]) >= 0.99)) { note("accel", acc, where + " f" + (i + 1)); stats.maxAccel = Math.max(stats.maxAccel, acc); }
    const ta = Math.abs(turns[i] - turns[i - 1]) / DT;
    note("turnAccel", ta, where + " f" + (i + 1));
    stats.maxTurnAccel = Math.max(stats.maxTurnAccel, ta);
  }
  stats.maxSpeed = Math.max(stats.maxSpeed, ...speeds);
  stats.maxTurn = Math.max(stats.maxTurn, ...turns);
  speeds.forEach((v, k) => { if (!opts.skip && v > (opts.returnFrom !== undefined && k + 1 > opts.returnFrom ? LIMIT.speedReturn : LIMIT.speed) + 1e-6) fails.push(`${where} f${k + 1}: speed ${v.toFixed(1)} m/s`); });
  turns.forEach((v, k) => { if (!opts.skip && v > (opts.returnFrom !== undefined && k + 1 > opts.returnFrom ? LIMIT.turnReturn : LIMIT.turn) + 1e-6) fails.push(`${where} f${k + 1}: turn rate ${v.toFixed(1)} deg/s`); });
  // gentle start: the first quarter second moves slowly
  if (!opts.skip && speeds.length > 15 && speeds[14] > 8) fails.push(`${where}: starts at ${speeds[14].toFixed(1)} m/s`);
  let initialTakeoffFrames = 0;
  while (initialTakeoffFrames < poses.length &&
         initialTakeoffFrames * DT < (opts.skip ? 0.8 : FP.FLY_CLIMB_S)) {
    const q = poses[initialTakeoffFrames];
    if (q.py - Math.max(field.sampleHeight(q.px, q.pz), field.waterLevel) >= FP.FLY_CLEARANCE_M) break;
    initialTakeoffFrames++;
  }
  let pinOut = false;
  for (let i = 0; i < poses.length; i++) {
    const p = poses[i];
    const g = field.sampleHeight(p.px, p.pz);
    const clear = p.py - Math.max(g, field.waterLevel);
    if (clear < stats.minGround) { stats.minGround = clear; }
    const homeDistance = Math.hypot(p.px - start0.px, p.pz - start0.pz);
    // The 3.3 s climb starts at the low player view. Only the initial, uninterrupted climb
    // and the last few metres of the landing may be below 8 m.
    const teeException = i < initialTakeoffFrames ||
      homeDistance < FP.FLY_TEE_RADIUS_M &&
      (opts.skip || (opts.returnFrom !== undefined && i >= opts.returnFrom));
    const required = teeException ? 1.0 : FP.FLY_CLEARANCE_M;
    if (clear < required - 1e-6) {
      stats.groundHits++;
      fails.push(where + " f" + i + ": camera " + clear.toFixed(2) + " m over ground (needs " + required + " m)");
    }
    const nearEnd = Math.min(Math.hypot(p.px - poses[0].px, p.py - poses[0].py, p.pz - poses[0].pz), Math.hypot(p.px - poses[poses.length-1].px, p.py - poses[poses.length-1].py, p.pz - poses[poses.length-1].pz));
    if (nearEnd < 12) continue;
    for (const o of nearbyObs(obs, p.px, p.pz, 1.5)) {
      const dxz = Math.hypot(o.x - p.px, o.z - p.pz);
      if (dxz < o.r + 1.5) {
        const c = p.py - (o.y + o.h);
        if (c < stats.minObstacle) stats.minObstacle = c;
        if (c < 1.0) {
        stats.obstacleHits++;
        const dStart = Math.hypot(o.x - poses[0].px, o.z - poses[0].pz);
        const dHome = Math.hypot(o.x - start0.px, o.z - start0.pz);
        const nearStart = Math.hypot(p.px - start0.px, p.pz - start0.pz) < 30 || Math.hypot(p.px - poses[poses.length - 1].px, p.pz - poses[poses.length - 1].pz) < 30;
        if (nearStart && Math.min(dStart, dHome) < o.r + 12) {
          const key = where.replace(/ skip@.*$/, "");
          if (!waiting.has(key)) waiting.set(key, `${o.kind} at (${o.x.toFixed(1)}, ${o.z.toFixed(1)}) ${o.h.toFixed(0)} m tall, crown r ${o.r.toFixed(1)}, ${Math.min(dStart, dHome).toFixed(1)} m from the start camera`);
        } else fails.push(`${where} f${i}: camera ${c.toFixed(1)} m vs ${o.kind} top (${o.h.toFixed(0)} m tall)`);
        break;
      }
      }
    }
    if (i > 0 && i < poses.length - 1) {
      let out = false;
      for (const asp of ASPECTS) if (!pinScreen(p, pin, asp).inside) out = true;
      if (out) { stats.pinOutFrames++; pinOut = true; }
    }
  }
  // Whole swept path against actual tree and set-piece heights: every segment between
  // consecutive frames is sampled, and the camera must stay at least TREE_MARGIN_M above
  // the crown of anything within 2 m of it horizontally. The fade cut is invisible (full fade)
  // and the player's own start view cannot be moved, so those are left out.
  {
    const TREE_MARGIN_M = 3;
    const SIDE_M = 2;
    for (let i = 1; i < poses.length; i++) {
      const p = poses[i], q = poses[i - 1];
      if (fades[i] >= 0.99 && fades[i - 1] >= 0.99) continue;
      const length = Math.hypot(p.px - q.px, p.py - q.py, p.pz - q.pz);
      const samples = Math.max(1, Math.ceil(length / 2));
      for (let k = 0; k <= samples; k++) {
        const u = k / samples;
        const x = q.px + (p.px - q.px) * u, y = q.py + (p.py - q.py) * u, z = q.pz + (p.pz - q.pz) * u;
        if (Math.hypot(x - start0.px, y - start0.py, z - start0.pz) < 12) continue;
        for (const o of nearbyObs(obs, x, z, SIDE_M)) {
          if (Math.hypot(o.x - x, o.z - z) >= o.r + SIDE_M) continue;
          const c = y - (o.y + o.h);
          stats.sweptMinClear = Math.min(stats.sweptMinClear ?? Infinity, c);
          if (c < TREE_MARGIN_M) {
            stats.sweptTreeHits = (stats.sweptTreeHits ?? 0) + 1;
            if (stats.sweptTreeHits <= 8) fails.push(where + " f" + i + ": swept path " + c.toFixed(1) + " m over a " + o.h.toFixed(0) + " m " + o.kind + " (needs " + TREE_MARGIN_M + " m)");
          }
        }
      }
    }
  }
  if (pinOut) { stats.pinRunsOut++; if (verbose) console.log("pin out:", where); }
  // every frame, including the first and last ones: the flag marker must be on screen
  for (let i = 0; i < poses.length; i++) {
    const p = poses[i];
    let out = false;
    for (const asp of ASPECTS) if (!pinScreen(p, pin, asp).inside) out = true;
    checkMarker(p, pin, where + " f" + i, out);
  }
  // No tree crown may cover more than 32 % of the frame, and no set piece more than 35 % before the green hold.
  for (let i = 0; i < poses.length; i++) {
    const p = poses[i];
    if (fades[i] >= 0.5) continue;
    if (Math.hypot(p.px - start0.px, p.py - start0.py, p.pz - start0.pz) < 12) continue;
    const f = dir(p);
    const r = norm(cross(f, [0, 1, 0]));
    const u = cross(r, f);
    const tv = Math.tan((p.fov * Math.PI) / 360);
    for (const o of obs) {
      // Upper bound of the projected fraction; skip objects too distant to cover 32 %.
      const dx = o.x - p.px, dz = o.z - p.pz;
      const bound = 2 * o.r * o.h / (tv * tv * (16 / 9) * 0.30);
      if (dx * dx + dz * dz > bound) continue;
      const c = [o.x, o.y + o.h * 0.55, o.z];
      const v = sub(c, P(p));
      const z = dot(v, f);
      if (z <= 1) continue;
      const hw = o.r / (z * tv * (16 / 9));
      const hh = (o.h * 0.5) / (z * tv);
      const cx = dot(v, r) / (z * tv * (16 / 9));
      const cy = dot(v, u) / (z * tv);
      const x0 = Math.max(-1, cx - hw), x1 = Math.min(1, cx + hw);
      const y0 = Math.max(-1, cy - hh), y1 = Math.min(1, cy + hh);
      if (x1 <= x0 || y1 <= y0) continue;
      const frac = ((x1 - x0) * (y1 - y0)) / 4;
      if (frac > (stats.maxFrameCover ?? 0)) { stats.maxFrameCover = frac; stats.maxFrameCoverAt = where + " f" + i + " " + o.kind; }
      // set pieces are only counted before the green hold
      if (o.kind === "setpiece" && opts.holdFrom !== undefined && i >= opts.holdFrom) continue;
      const limit = o.kind === "setpiece" ? 0.38 : 0.32;
      if (frac > limit) {
        stats.frameCoverHits = (stats.frameCoverHits ?? 0) + 1;
        if (stats.frameCoverHits <= 10) fails.push(where + " f" + i + ": " + o.kind + " covers " + Math.round(frac * 1000) / 10 + " % of the frame" + " [cam h " + (p.py - field.sampleHeight(p.px, p.pz)).toFixed(1) + ", obj dist " + Math.hypot(o.x - p.px, o.z - p.pz).toFixed(1) + ", r " + o.r.toFixed(1) + ", h " + o.h.toFixed(1) + ", depth " + z.toFixed(1) + "]");
      }
    }
  }
  // VIEW test: during the leg no single tree or prop may cover more than 25 % of the picture for
  // more than 0.5 s. Any tree, prop or set piece that would cover > 25 % fades out over 0.3 s while the flyover runs, so it
  // does not count; the raw (unhidden) result is recorded to report which holes were affected.
  if (!opts.skip) {
    const end = Math.min(poses.length - 1, opts.holdFrom ?? poses.length - 1);
    const runHidden = new Map(), runRaw = new Map(), curHidden = new Map(), curRaw = new Map(), lastHidden = new Map(), lastRaw = new Map();
    const bump = (cur, last, run, oi, i) => { const c = last.get(oi) === i - 1 ? (cur.get(oi) ?? 0) + 1 : 1; cur.set(oi, c); last.set(oi, i); run.set(oi, Math.max(run.get(oi) ?? 0, c)); };
    for (let i = 0; i <= end; i++) {
      const p = poses[i];
      if (fades[i] >= 0.5) continue;
      const f = dir(p);
      const r = norm(cross(f, [0, 1, 0]));
      const uu = cross(r, f);
      const tv = Math.tan((p.fov * Math.PI) / 360);
      obs.forEach((o, oi) => {
        const dx = o.x - p.px, dz = o.z - p.pz;
        if (dx * dx + dz * dz > 2 * o.r * o.h / (tv * tv * (16 / 9) * 0.25)) return;
        const c = [o.x, o.y + o.h * 0.55, o.z];
        const v = sub(c, P(p));
        const z = dot(v, f);
        if (z <= 1) return;
        const hw = o.r / (z * tv * (16 / 9));
        const hh = (o.h * 0.5) / (z * tv);
        const cx = dot(v, r) / (z * tv * (16 / 9));
        const cy = dot(v, uu) / (z * tv);
        const x0 = Math.max(-1, cx - hw), x1 = Math.min(1, cx + hw);
        const y0 = Math.max(-1, cy - hh), y1 = Math.min(1, cy + hh);
        if (x1 <= x0 || y1 <= y0) return;
        const frac = ((x1 - x0) * (y1 - y0)) / 4;
        if (frac <= 0.25) return;
        bump(curRaw, lastRaw, runRaw, oi, i);
        const dy = p.py < o.y ? o.y - p.py : p.py > o.y + o.h ? p.py - (o.y + o.h) : 0;
        const sr = Math.hypot(o.r, o.h * 0.5);
        // runtime: anything that would cover > 25 % fades out over 0.3 s (18 frames), except landmark
        // buildings beyond the green; so it can be seen for at most the fade time.
        const hole = field.hole;
        const gdx = hole.greenPos[0] - hole.teePos[0], gdz = hole.greenPos[1] - hole.teePos[1], gl = Math.hypot(gdx, gdz) || 1;
        const beyond = ((o.x - hole.greenPos[0]) * gdx + (o.z - hole.greenPos[1]) * gdz) / gl > 25;
        const landmark = beyond && o.kind === "setpiece";
        const fadedFor = curRaw.get(oi) ?? 0;
        const near = !landmark && fadedFor > 18;
        if (!near) bump(curHidden, lastHidden, runHidden, oi, i);
      });
    }
    const longest = (m) => Math.max(0, ...m.values());
    const rawN = longest(runRaw), hidN = longest(runHidden);
    if (rawN > 30) viewAffected.add(where.replace(/ \w+$/, ""));
    stats.viewRawRuns = (stats.viewRawRuns ?? 0) + (rawN > 30 ? 1 : 0);
    if (hidN > 30) {
      stats.viewHits = (stats.viewHits ?? 0) + 1;
      fails.push(where + ": a tree or prop covers more than 25 % of the picture for " + (hidN / 60).toFixed(2) + " s");
    }
  }
  // Vertical smoothness over the flight leg: at most 25 m/s² and at most four sign changes
  // of the (smoothed) vertical acceleration, so the height is one climb and one glide.
  if (!opts.skip) {
    const end = Math.min(poses.length - 1, opts.holdFrom ?? poses.length - 1);
    const ay = [];
    for (let i = 1; i < end; i++) ay.push((poses[i + 1].py - 2 * poses[i].py + poses[i - 1].py) / (DT * DT));
    const sm = ay.map((_, i) => { let s = 0, c = 0; for (let k = -9; k <= 9; k++) { const q = i + k; if (q >= 0 && q < ay.length) { s += ay[q]; c++; } } return s / c; });
    let signs = 0, last = 0;
    for (const a of sm) { const sg = a > 1.5 ? 1 : a < -1.5 ? -1 : 0; if (sg && sg !== last) { if (last) signs++; last = sg; } }
    const mx = Math.max(0, ...ay.map(Math.abs));
    stats.maxVertAccel = Math.max(stats.maxVertAccel ?? 0, mx);
    stats.maxVertSignChanges = Math.max(stats.maxVertSignChanges ?? 0, signs);
    if (mx > 25.01) fails.push(where + ": vertical acceleration " + mx.toFixed(1) + " m/s^2");
    if (signs > 4) { stats.vertSignBad = (stats.vertSignBad ?? 0) + 1; fails.push(where + ": vertical acceleration changes sign " + signs + " times"); }
  }
  // Smoothness: angular velocity and angular jerk of the look direction, at 60 fps and at 30 fps.
  for (const fps of [60, 30]) {
    const stride = Math.round(60 / fps);
    const dt = stride / 60;
    const ds = [];
    for (let i = stride; i < poses.length; i += stride) {
      let cut = false;
      for (let k = i - stride; k <= i; k++) if (fades[k] >= 0.5) cut = true; // a cut hidden anywhere inside the step
      ds.push(cut ? null : ang(dir(poses[i - stride]), dir(poses[i])));
    }
    const vel = ds.map((d) => (d === null ? null : d / dt));
    const acc = [];
    for (let i = 1; i < vel.length; i++) acc.push(vel[i] === null || vel[i - 1] === null ? null : (vel[i] - vel[i - 1]) / dt);
    const jerk = [];
    for (let i = 1; i < acc.length; i++) jerk.push(acc[i] === null || acc[i - 1] === null ? 0 : (acc[i] - acc[i - 1]) / dt);
    const key = "fps" + fps;
    stats["maxAngVel_" + key] = Math.max(stats["maxAngVel_" + key] ?? 0, ...vel.map((v) => v ?? 0), 0);
    stats["maxAngJerk_" + key] = Math.max(stats["maxAngJerk_" + key] ?? 0, ...jerk.map(Math.abs), 0);
    for (let q = 0; q < jerk.length; q++) if (Math.abs(jerk[q]) >= (stats["maxAngJerk_" + key] ?? 0) - 1e-9) stats["maxAngJerkAt_" + key] = where + " f" + (q + 3) * stride;
    const sj = jerk.map(Math.abs).sort((x, y) => x - y);
    stats["p99AngJerk_" + key] = Math.max(stats["p99AngJerk_" + key] ?? 0, sj[Math.floor(sj.length * 0.99)] ?? 0);
  }
}

// Pacing checks on the baked path, independent of skipped flights.
const pacingFailures = [];
function elevatedMonotonic(plan) {
  let top = 0;
  for (let t = 0; t <= Math.min(plan.legS, FP.FLY_CLIMB_S); t += DT) {
    if (FP.plannedPose(plan, t).py > FP.plannedPose(plan, top).py) top = t;
  }
  for (let t = top; t + DT <= plan.legS; t += DT) {
    if (FP.plannedPose(plan, t + DT).py > FP.plannedPose(plan, t).py + 1e-5) return false;
  }
  return FP.plannedPose(plan, plan.legS).py < FP.plannedPose(plan, top).py;
}

function pacing(plan, field, where) {
  const fail = (message) => {
    const line = where + ": pacing " + message;
    fails.push(line);
    pacingFailures.push(line);
  };
  const check = (ok, message) => { if (!ok) fail(message); };
  const dur = FP.flyoverDuration(plan);
  const dist = (a, b) => Math.hypot(a.px - b.px, a.py - b.py, a.pz - b.pz);
  const stretch = plan.stretch ?? 1;
  check(stretch >= 1 - 1e-8 && stretch <= (plan.short ? 1.40 : 1.25) + 1e-8, "time stretch " + stretch.toFixed(3));
  if (stretch > 1) stats.stretchedRuns = (stats.stretchedRuns ?? 0) + 1;
  if (plan.short) {
    stats.shortRuns = (stats.shortRuns ?? 0) + 1;
    check(dur / stretch >= 5 - DT && dur / stretch <= 6 + DT, "short flight duration " + dur.toFixed(2));
    let peak = -Infinity;
    for (let t = 0; t <= plan.legS; t += DT) {
      const q = FP.plannedPose(plan, t);
      peak = Math.max(peak, q.py - FP.flySurface(field, q.px, q.pz));
    }
    stats.shortPeakMin = Math.min(stats.shortPeakMin ?? Infinity, peak);
    stats.shortPeakMax = Math.max(stats.shortPeakMax ?? -Infinity, peak);
  } else {
    const timing = (actual, expected) => plan.stretch
      ? actual + DT * 0.5 >= expected && actual <= expected + (dur / stretch) * 0.25 + DT
      : Math.abs(actual - expected) < 1e-8;
    check(timing(plan.arcS ?? 0, 2.4), "green arc " + plan.arcS + " s");
    check(timing(plan.holdS - (plan.arcS ?? 0), 1), "green settling " + (plan.holdS - (plan.arcS ?? 0)).toFixed(3) + " s");
    check(timing(plan.outroS, 3), "return duration " + plan.outroS.toFixed(3) + " s");
  }

  let low = null, stopped = null;
  let initialTakeoff = true;
  const count = Math.round((plan.returnFade ? plan.returnAt : dur) / DT);
  for (let i = 0; i <= count; i++) {
    const t = Math.min(dur, i * DT);
    const a = FP.plannedPose(plan, t);
    const b = FP.plannedPose(plan, Math.min(dur, t + DT));
    const fromStart = Math.hypot(a.px - plan.start.px, a.pz - plan.start.pz);
    if (initialTakeoff && (t >= FP.FLY_CLIMB_S ||
        a.py - Math.max(field.sampleHeight(a.px, a.pz), field.waterLevel) >= FP.FLY_CLEARANCE_M))
      initialTakeoff = false;
    const teeTransition = initialTakeoff || t >= plan.returnAt && fromStart < FP.FLY_TEE_RADIUS_M;
    if (!teeTransition) {
      for (let k = 0; k <= 4; k++) {
        const u = k / 4;
        const x = a.px + (b.px - a.px) * u;
        const y = a.py + (b.py - a.py) * u;
        const z = a.pz + (b.pz - a.pz) * u;
        const d = Math.hypot(x - plan.start.px, z - plan.start.pz);
        if (t >= plan.returnAt && d < FP.FLY_TEE_RADIUS_M) continue;
        const c = y - Math.max(field.sampleHeight(x, z), field.waterLevel);
        if (!(c >= FP.FLY_CLEARANCE_M - 1e-6) && (!low || c < low.c)) low = { c, t };
      }
    }
    if (t >= 0.5 && t + DT <= plan.returnAt && dist(a, b) / DT < 0.5 && stopped === null) stopped = t;
  }
  if (low) fail("clearance " + low.c.toFixed(2) + " m at " + low.t.toFixed(2) + " s (needs 8 m)");
  if (stopped !== null) fail("camera stopped at " + stopped.toFixed(2) + " s before return");

  const arrival = FP.plannedPose(plan, plan.legS);
  const endGreen = FP.plannedPose(plan, plan.returnAt);
  check(endGreen.py < arrival.py - 0.2, "green arc does not descend");
  check(Math.hypot(endGreen.px - plan.pin[0], endGreen.pz - plan.pin[2]) <
        Math.hypot(arrival.px - plan.pin[0], arrival.pz - plan.pin[2]), "green arc does not approach the pin");
  let descending = true, looking = true;
  for (let t = plan.legS + DT; t <= plan.returnAt + 1e-8; t += DT) {
    const a = FP.plannedPose(plan, t - DT), b = FP.plannedPose(plan, t);
    if (b.py > a.py + 0.02) descending = false;
    const toPin = norm(sub(plan.pin, P(b)));
    if (ang(dir(b), toPin) > 20) looking = false;
  }
  check(descending, "green arc climbs");
  check(looking, "green arc does not look at the pin");

  const asp = plan.aspect ?? 16 / 9;
  const h0 = FP.plannedPose(plan, 0), hf = FP.plannedPose(plan, dur);
  check(Math.abs(h0.fov - plan.start.fov) < 1e-8 && Math.abs(hf.fov - plan.start.fov) < 1e-8, "tee lens changed");
  // Check the aerial lens while the camera is actually in cruise. On short forward tees the
  // midpoint can already be in the descent; use the last cruise moment before 85 m instead.
  let aerialT = plan.legS * 0.5;
  const atMid = FP.plannedPose(plan, aerialT);
  if (Math.hypot(atMid.px - plan.pin[0], atMid.pz - plan.pin[2]) <= 85) {
    let lastCruise = -1;
    for (let t = Math.min(1.5, plan.legS); t < plan.legS; t += DT) {
      const q = FP.plannedPose(plan, t);
      if (Math.hypot(q.px - plan.pin[0], q.pz - plan.pin[2]) > 85) lastCruise = t;
    }
    if (lastCruise >= 0) aerialT = lastCruise;
  }
  const mid = FP.plannedPose(plan, aerialT);
  const midFov = FP.flyHorizontalFov(mid.fov, asp);
  const greenFov = FP.flyHorizontalFov(endGreen.fov, asp);
  if (plan.short) {
    const tee = FP.flyHorizontalFov(plan.start.fov, asp);
    const maxDiff = Math.max(...(plan.track.fov ?? []).map((v) => Math.abs(FP.flyHorizontalFov(v, asp) - tee)));
    check(maxDiff <= 4 + 1e-6, "short flight lens differs from tee by " + maxDiff.toFixed(2));
  } else {
    check(midFov >= 65 && midFov <= 68, "aerial horizontal FOV " + midFov.toFixed(2));
    check(greenFov >= 56 && greenFov <= 60, "green horizontal FOV " + greenFov.toFixed(2));
  }
  let lensJump = 0;
  const trackFov = plan.track.fov ?? [];
  for (let i = 1; i < trackFov.length; i++) lensJump = Math.max(lensJump, Math.abs(FP.flyHorizontalFov(trackFov[i], asp) - FP.flyHorizontalFov(trackFov[i - 1], asp)));
  check(lensJump < 1.5, "lens changes abruptly by " + lensJump.toFixed(2) + " deg");

  for (const [label, q] of [["arrival", arrival], ["green end", endGreen]]) {
    const r = Math.hypot(q.px - plan.pin[0], q.pz - plan.pin[2]);
    const h = q.py - field.sampleHeight(plan.pin[0], plan.pin[2]);
    check(r >= 18 - 1e-6 && r <= 22 + 1e-6, label + " distance to pin " + r.toFixed(2) + " m");
    // Above 9 m, allow only the height needed to clear nearby ground during the next 1.5 s.
    const at = label === "arrival" ? plan.legS : plan.returnAt;
    let highest = -Infinity;
    for (let k = 0; k <= 6; k++) {
      const c = FP.plannedPose(plan, Math.min(plan.returnFade ? plan.returnAt : dur, at + 1.5 * k / 6));
      highest = Math.max(highest, FP.flySurface(field, c.px, c.pz));
      for (const rr of [6, 12]) {
        for (let j = 0; j < 16; j++) {
          const angle = j * Math.PI / 8;
          highest = Math.max(highest, FP.flySurface(field, c.px + Math.cos(angle) * rr, c.pz + Math.sin(angle) * rr));
        }
      }
    }
    const needed = highest + FP.FLY_CLEARANCE_M + 1 - field.sampleHeight(plan.pin[0], plan.pin[2]);
    const maxHeight = Math.min(16, Math.max(9, needed));
    const descendingGlide = !!plan.elevated && h > maxHeight && elevatedMonotonic(plan);
    check(h >= 7 - 1e-6 && (h <= maxHeight + 1e-6 || descendingGlide), label + " height above green " + h.toFixed(2) + " m (maximum " + maxHeight.toFixed(2) + " m)");
  }

  const cruise = [];
  const cruiseStart = plan.elevated ? plan.legS * 0.3 : FP.FLY_CLIMB_S;
  const cruiseEnd = plan.elevated ? plan.legS * 0.7 : plan.legS;
  for (let t = cruiseStart; t < cruiseEnd; t += 0.1) {
    const q = FP.plannedPose(plan, t);
    if (plan.elevated || Math.hypot(q.px - plan.pin[0], q.pz - plan.pin[2]) > 90)
      cruise.push(q.py - FP.flySurface(field, q.px, q.pz));
  }
  if (cruise.length && !plan.short) {
    const long = plan.cruiseH > 23;
    const lo = long ? 24 : 19, hi = long ? 30 : 24;
    // A single smooth envelope may pass higher above valleys; it must still clear the lower
    // cruise bound and come down to the intended band somewhere along the hole.
    const below = cruise.filter((h) => h < lo - 0.5).length;
    const within = cruise.filter((h) => h >= lo - 0.5 && h <= hi + 0.5).length;
    stats.cruiseMax = Math.max(stats.cruiseMax ?? 0, ...cruise);
    check(below <= cruise.length * 0.1, "cruise below " + lo + " m in " + below + "/" + cruise.length + " samples");
    check(within > 0 || cruise.every((h) => h >= lo - 0.5 && h <= hi + 25) || (plan.elevated && elevatedMonotonic(plan)), "cruise never reaches the intended " + lo + "-" + hi + " m band");
  }
  if (plan.elevated) {
    let descent = 0;
    for (let t = FP.FLY_CLIMB_S; t + DT <= plan.legS; t += DT) {
      descent = Math.max(descent, (FP.plannedPose(plan, t).py - FP.plannedPose(plan, t + DT).py) / DT);
    }
    check(descent <= 6.05, "descent from elevated tee " + descent.toFixed(2) + " m/s");
  }


  if (plan.returnFade) {
    const actual = sampleRun(FP.startFlyoverState(plan));
    const first = actual.fades.findIndex((f) => f > 0);
    const last = actual.length - 1;
    check(first >= 0, "return fade never started");
    if (first >= 0) {
      const elapsed = (last - first + 1) * DT;
      check(elapsed >= 0.25 - DT && elapsed <= 0.25 + 3 * DT + 1e-6, "return fade duration " + elapsed.toFixed(3));
      let black = false;
      const from = FP.plannedPose(plan, plan.returnAt);
      for (let i = first; i <= last; i++) {
        if (actual.fades[i] >= 0.99) black = true;
        const nearFrom = dist(actual[i], from) <= 3;
        const atStart = poseDiff(actual[i], plan.start) < 1e-6;
        check(nearFrom || atStart, "return fade moved the camera too far");
        if (i > 0 && atStart && poseDiff(actual[i - 1], plan.start) > 1e-6)
          check(actual.fades[i] >= 0.99 && actual.fades[i - 1] >= 0.99, "return fade cut is visible");
        if (i > 0 && nearFrom && !atStart)
          check(dist(actual[i], actual[i - 1]) / DT <= 58, "return fade drift is too fast");
      }
      check(black, "return fade never covered the picture");
      check(poseDiff(actual[last], plan.start) < 1e-6, "return fade did not end at tee");
    }
    stats.returnFades = (stats.returnFades ?? 0) + 1;
    stats.pacingRuns = (stats.pacingRuns ?? 0) + 1;
    return;
  }

  const steps = [];
  const n = Math.round(plan.outroS / DT);
  for (let i = 1; i <= n; i++) {
    const a = FP.plannedPose(plan, plan.returnAt + (i - 1) * plan.outroS / n);
    const b = FP.plannedPose(plan, plan.returnAt + i * plan.outroS / n);
    steps.push(dist(a, b));
  }
  const sorted = steps.slice().sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const largest = sorted[sorted.length - 1];
  check(largest <= 2 * median + 1e-6, "return largest step " + largest.toFixed(3) + " m > 2 x median " + median.toFixed(3) + " m");
  check(largest / (plan.outroS / n) <= LIMIT.speedReturn + 1e-6, "return speed " + (largest / (plan.outroS / n)).toFixed(1) + " m/s exceeds cap");
  check(steps[0] < median * 0.2 && steps[steps.length - 1] < median * 0.2, "return does not ease in and out");
  let maxChange = 0;
  for (let i = 1; i < steps.length; i++) maxChange = Math.max(maxChange, Math.abs(steps[i] - steps[i - 1]));
  check(maxChange <= Math.max(0.05, median * 0.15), "return step changes abruptly by " + maxChange.toFixed(3) + " m");

  // Consecutive return steps must not reverse direction.
  let reverse = false;
  for (let i = 2; i <= n; i++) {
    const a = FP.plannedPose(plan, plan.returnAt + (i - 2) * plan.outroS / n);
    const b = FP.plannedPose(plan, plan.returnAt + (i - 1) * plan.outroS / n);
    const c = FP.plannedPose(plan, plan.returnAt + i * plan.outroS / n);
    if (dot(sub(P(b), P(a)), sub(P(c), P(b))) < -1e-8) reverse = true;
  }
  check(!reverse, "return reverses direction");
  stats.pacingRuns = (stats.pacingRuns ?? 0) + 1;
  stats.pacingMaxReturnSpeed = Math.max(stats.pacingMaxReturnSpeed ?? 0, largest / (plan.outroS / n));
  stats.pacingMaxReturnRatio = Math.max(stats.pacingMaxReturnRatio ?? 0, largest / Math.max(median, 1e-9));
}

const only = (process.argv.find((a) => a.startsWith("--course=")) ?? "").slice(9);
// --only=course:hole[,course:hole...]; holes are numbered as in the game.
const selectedHoles = new Set((process.argv.find((a) => a.startsWith("--only=")) ?? "").slice(7).split(",").filter(Boolean));
for (const [theme, [file, name]] of Object.entries(COURSES)) {
  if (only && !only.split(",").includes(theme)) continue;
  const holes = (await import(R + `src/modes/fantasy/${file}.ts`))[name];
  for (const hole of holes) {
    if (selectedHoles.size && !selectedHoles.has(theme + ':' + hole.holeNumber)) continue;
    const field = new CourseField(hole, theme);
    const obs = obstaclesOf(field);
    if (obs.length) stats.treeRuns++;
    const [pinX, pinZ] = field.pinPos;
    const pin = [pinX, field.sampleHeight(pinX, pinZ) + 2.65, pinZ];
    const tees = [];
    const teeIds = ["autumn-ridge", "magic-golf", "block-kingdom"].includes(theme)
      ? ["white", "yellow", "red", "orange"] : ["yellow"];
    for (const id of teeIds) {
      const s = teeSpot(field, id);
      if (!tees.some((t) => Math.hypot(t.s.x - s.x, t.s.z - s.z) < 1)) tees.push({ id, s });
    }
    for (const { id, s } of tees) {
      const where = `${theme} h${hole.holeNumber} ${id}`;
      const start = teeView(field, s);
      const ball = { x: s.x, z: s.z };
      const plan = FP.buildFlyover(start, field, ball, hole.distanceM);
      const st = FP.startFlyoverState(plan);
      const poses = sampleRun(st);
      stats.runs++;
      if (poseDiff(poses[0], start) > 1e-6) { stats.startMismatch++; fails.push(where + ": first pose differs from start"); }
      if (poseDiff(poses[poses.length - 1], start) > 1e-6) { stats.endMismatch++; fails.push(where + ": last pose differs from start"); }
      pacing(plan, field, where);
      {
        const expected = FP.flyOutboundSeconds(Math.max(
          Math.hypot(s.x - pinX, s.z - pinZ),
          plan.cruiseS, 0));
        // The route follows the centre line, which can be longer than the straight distance.
        const straight = Math.hypot(s.x - pinX, s.z - pinZ);
        const lo = FP.flyOutboundSeconds(straight);
        const isShort = straight < 110;
        if (isShort !== !!plan.short) fails.push(where + ": wrong profile for " + straight.toFixed(0) + " m");
        const growth = FP.flyoverDuration(plan) - FP.flyoverDuration(plan) / (plan.stretch ?? 1);
        if (!isShort && (plan.legS + 0.02 < lo || plan.legS - growth > Math.min(20, 6 + Math.max(0, lo - 6) + 3)))
          fails.push(where + ": outbound duration " + plan.legS.toFixed(2) + " s for " + straight.toFixed(0) + " m (minimum " + expected.toFixed(2) + " s)");
        const v0 = Math.hypot(poses[1].px - poses[0].px, poses[1].pz - poses[0].pz) / DT;
        if (v0 > 1) fails.push(where + ": horizontal start speed " + v0.toFixed(2) + " m/s");
      }
      analyse(poses, field, obs, pin, where, { holdFrom: Math.round(plan.legS / DT), returnFrom: Math.round(plan.returnAt / DT) });

      // dogleg: during the cruise the camera should stay near the centre line between ball and green
      const S = field.samples;
      const sBall = FP.alongOf(field, s.x, s.z);
      const iB = Math.round(sBall * (S.length - 1));
      let bend = 0;
      {
        const a = S[iB], b = S[S.length - 1];
        const chord = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        for (let i = iB; i < S.length; i++) bend = Math.max(bend, Math.abs((S[i].x - a.x) * (b.z - a.z) - (S[i].z - a.z) * (b.x - a.x)) / chord);
      }
      if (bend > 25) {
        let maxOff = 0;
        for (let t = plan.legS * 0.3; t <= plan.legS * 0.8; t += DT) {
          const p = FP.plannedPose(plan, t);
          let d = Infinity;
          for (let i = iB; i < S.length; i++) d = Math.min(d, Math.hypot(S[i].x - p.px, S[i].z - p.pz));
          maxOff = Math.max(maxOff, d);
        }
        stats.doglegMax = Math.max(stats.doglegMax, maxOff);
        if (maxOff > Math.max(30, hole.fairwayWidth ?? 30)) { stats.doglegBad++; fails.push(`${where}: cruise ${maxOff.toFixed(0)} m off the centre line on a dogleg (bend ${bend.toFixed(0)} m)`); }
      }

      // skip at several moments: returns to the start without overshooting past it
      const dur = plan.returnFade ? plan.returnAt : FP.flyoverDuration(plan);
      for (const frac of [0.03, 0.1, 0.2, 0.35, 0.5, 0.7, 0.85, 0.97]) {
        const st2 = FP.startFlyoverState(plan);
        const tSkip = dur * frac;
        while (st2.t < tSkip) { FP.advanceFlyover(st2, DT); }
        const before = FP.flyoverPose(st2);
        FP.skipFlyover(st2);
        const rp = [before];
        const fades2 = [FP.flyoverFade(st2)];
        let guard = 0;
        while (!st2.done && guard++ < 3600) { FP.advanceFlyover(st2, DT); rp.push(FP.flyoverPose(st2)); fades2.push(FP.flyoverFade(st2)); }
        const w = `${where} skip@${frac}`;
        if (poseDiff(rp[rp.length - 1], start) > 1e-6) fails.push(w + ": did not end on the start view");
        // continuity at the skip: first step after skip vs last step before
        rp.fades = fades2;
        stats.skipRuns = (stats.skipRuns ?? 0) + 1;
        if (!st2.done) fails.push(w + ": Skip did not finish");
        const skipTime = (rp.length - 1) * DT;
        if (st2.skipFade) {
          stats.skipFades = (stats.skipFades ?? 0) + 1;
          if (skipTime < 0.25 - DT || skipTime > 0.25 + 3 * DT + 1e-6) fails.push(w + ": Skip fade duration " + skipTime.toFixed(2) + " s");
          let black = false;
          for (let i = 0; i < rp.length; i++) {
            if (fades2[i] >= 0.99) black = true;
            const atFrom = poseDiff(rp[i], before) < 1e-6;
            const atTo = poseDiff(rp[i], start) < 1e-6;
            if (!atFrom && !atTo) { fails.push(w + ": Skip fade moved the camera"); break; }
            if (i > 0 && poseDiff(rp[i], rp[i - 1]) > 1e-6 && !(fades2[i] >= 0.99 && fades2[i - 1] >= 0.99))
              fails.push(w + ": Skip fade cut is visible");
          }
          if (!black) fails.push(w + ": Skip fade never covered the picture");
        } else {
          stats.skipBlends = (stats.skipBlends ?? 0) + 1;
          if (st2.ret && st2.ret.arc > 12 + 1e-6) fails.push(w + ": Skip hump exceeds 12 m");
          if (st2.ret && st2.ret.arc > 0) stats.skipHumps = (stats.skipHumps ?? 0) + 1;
        }
        if (!st2.skipFade && (skipTime < 0.6 - 1e-6 || skipTime > 0.8 + DT + 1e-6)) fails.push(w + ": Skip duration " + skipTime.toFixed(2) + " s");
        // Every Skip frame lies on the straight horizontal line from the current pose to the tee.
        for (const q of rp) {
          const dx = start.px - before.px, dz = start.pz - before.pz;
          const len = Math.hypot(dx, dz);
          if (len > 0.01) {
            const off = Math.abs((q.px - before.px) * dz - (q.pz - before.pz) * dx) / len;
            if (off > 0.01) { fails.push(w + ": Skip leaves the direct line by " + off.toFixed(2) + " m"); break; }
          }
        }
        for (const q of rp) {
          const f0 = Math.min(before.fov, start.fov), f1 = Math.max(before.fov, start.fov);
          if (q.fov < f0 - 1e-6 || q.fov > f1 + 1e-6) { fails.push(w + ": Skip lens outside its blend"); break; }
        }
        if (rp.some((q) => !Object.values(q).every(Number.isFinite))) fails.push(w + ": Skip produced an invalid pose");
        // The first rendered Skip frame stays close to the view at the moment Skip was pressed.
        if (rp.length > 1) {
          const d1 = Math.hypot(rp[1].px - before.px, rp[1].py - before.py, rp[1].pz - before.pz);
          const total = Math.hypot(before.px - start.px, before.py - start.py, before.pz - start.pz);
          if (d1 > Math.max(3, total * 0.15)) fails.push(w + ": Skip jumps " + d1.toFixed(1) + " m on its first frame");
        }
        analyse(rp, field, obs, pin, w, { skip: true }, start);
        // overshoot: does the return pass beyond the start, away from where it came from?
        const from = [before.px, 0, before.pz], S0 = [start.px, 0, start.pz];
        const axis = norm(sub(S0, from));
        let over = 0;
        for (const p of rp) over = Math.max(over, dot(sub([p.px, 0, p.pz], S0), axis));
        if (over > 0.5) { stats.skipOvershoot++; fails.push(`${w}: return overshoots the start by ${over.toFixed(1)} m`); }
        stats.skipMaxOvershoot = Math.max(stats.skipMaxOvershoot, over);
      }
    }
  }
}

// Synthetic directions, including straight behind the camera.
{
  const panels = MARKER_SCREENS[0].panels;
  for (const [x, y, behind] of [[640, 360, true], [100, 100, true], [-500, 300, false], [2000, 300, false], [640, -400, false], [640, 1300, false], [1180, 200, false]]) {
    const q = PM.placePinMarker({ W: 1280, H: 720, x, y, behind, baseX: x, baseY: y, baseBehind: behind, cardW: 84, cardH: 62, panels });
    if (q.l < 0 || q.t < 0 || q.l + q.w > 1280 || q.t + q.h > 720 || panels.some((o) => PM.overlaps({ l: q.l, t: q.t, r: q.l + q.w, b: q.t + q.h }, o)))
      fails.push("synthetic flag marker: bad placement at " + [x, y, behind].join(","));
  }
  assert.ok(PM.flyoverMarkerFraction(200) >= 0.06 && PM.flyoverMarkerFraction(200) <= 0.07);
  assert.equal(PM.flyoverMarkerFraction(49), 0.04);
  assert.equal(PM.flyoverMarkerFraction(0), 0.04);
  if (PM.pinMarkerVisible(2, true, false) || !PM.pinMarkerVisible(2, false, false) || !PM.pinMarkerVisible(2, true, true) || !PM.pinMarkerVisible(10, true, false))
    fails.push("flag marker visibility rule");
}
if (stats.markerFrames === 0) fails.push("flag marker: no frames checked");

console.log(JSON.stringify(stats, null, 1));
console.log("worst", JSON.stringify(worst, null, 1));
console.log("fails", fails.length);
console.log("view: holes affected before hiding", viewAffected.size, [...viewAffected].join(", "));
console.log("waiting on swi-163 (start crown):", waiting.size);
for (const [k, v] of waiting) console.log("   ", k + ": " + v);
const kinds = {};
for (const f of fails) { const k = f.replace(/^.*?(: )/, "$1").replace(/[\d.-]+/g, "#").split(" f")[0]; kinds[k] = (kinds[k] ?? 0) + 1; }
console.log("fail kinds", JSON.stringify(kinds));
if (process.env.FLY_ALL_FAILS) for (const f of fails) console.log("FULL", f);
for (const f of fails.filter((f,i,a)=>a.findIndex(g=>g.split(" f")[0]===f.split(" f")[0] && g.replace(/[\d.-]+/g,"")===f.replace(/[\d.-]+/g,""))===i)) console.log("  ", f);

assert.equal(fails.length, 0, "Flyover test failed: " + fails.length + " failures");
assert.equal(pacingFailures.length, 0, "Flyover pacing failed:" + String.fromCharCode(10) + pacingFailures.slice(0, 30).join(String.fromCharCode(10)));
