// The rules of Bullseye.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const G = await import("../src/modes/arena/targetGames.ts");

// Bullseye: the rings and their points
assert.deepEqual(G.bullseyeRing(0, 60), { ring: 0, points: 50 });
assert.deepEqual(G.bullseyeRing(3, 60), { ring: 0, points: 50 }, "a ball on the line is in");
assert.deepEqual(G.bullseyeRing(3.01, 60), { ring: 1, points: 25 });
assert.deepEqual(G.bullseyeRing(19, 60), { ring: 4, points: 5 });
assert.deepEqual(G.bullseyeRing(19.5, 60), { ring: -1, points: 0 });
assert.equal(G.bullseyeScale(15), 0.5, "a target close by has small rings, but not tiny ones");
assert.equal(G.bullseyeScale(180), 2.2, "a far one large ones, but not endless");
assert.deepEqual(G.bullseyeRing(1.5, 15), { ring: 0, points: 50 }, "15 m out the bullseye is 1.5 m");
assert.deepEqual(G.bullseyeRing(1.6, 15), { ring: 1, points: 25 });
assert.deepEqual(G.bullseyeRing(40, 180), { ring: 4, points: 5 }, "180 m out the last ring reaches 41.8 m");

// Bullseye: the first ball sets the target, the next five are scored, then a new round
{
  const child = G.newBullseyePlayer();
  const set = G.bullseyeBall(child, 15.4, -3);
  assert.deepEqual(set, { kind: "set", targetM: 15.4 }, "where the first ball stops is how far out the target stands (on the line)");
  let r = G.bullseyeBall(child, 15.4, 0);
  assert.equal(r.kind, "ball");
  assert.equal(r.points, 50);
  assert.equal(r.ball, 1);
  r = G.bullseyeBall(child, 13, 1);
  assert.equal(r.points, 25, "2.6 m off at 15 m: the second ring");
  r = G.bullseyeBall(child, 4, 0);
  assert.equal(r.points, 0, "far short: nothing");
  G.bullseyeBall(child, 15, 0.5);
  r = G.bullseyeBall(child, 16, -0.5);
  assert.equal(r.ball, G.BULLSEYE_BALLS);
  assert.equal(r.roundOver, true);
  assert.equal(child.targetM, null, "after five balls the next one sets a new target");
  assert.equal(child.rounds, 1);
  assert.equal(child.points, 50 + 25 + 0 + 50 + 50);
  assert.equal(G.bullseyeBall(child, 3, 0).targetM, G.BULLSEYE_MIN_M, "a dribble sets the nearest target there is");
  const adult = G.newBullseyePlayer();
  assert.equal(G.bullseyeBall(adult, 187, 12).targetM, 187);
  assert.equal(G.bullseyeBall(adult, 183, 3).points, 50, "5 m off at 187 m is still the bullseye (6.6 m there)");
  assert.equal(G.bullseyeBall(adult, 180, 4).points, 25, "8 m off is the second ring");
  assert.equal(G.bullseyeBall(G.newBullseyePlayer(), 400, 0).targetM, G.BULLSEYE_MAX_M);
}

// The hill: always downwards, and every target seen from above
{
  assert.equal(G.bullseyeDrop(0), 0);
  assert.equal(G.bullseyeDrop(-20), 0, "level behind the tee");
  const EYE_M = 2.9;
  for (let d = G.BULLSEYE_MIN_M; d <= G.BULLSEYE_MAX_M; d++) {
    assert.ok(G.bullseyeDrop(d) > G.bullseyeDrop(d - 1), `the range falls all the way (${d} m)`);
    const sight = Math.atan((EYE_M + G.bullseyeDrop(d)) / (d + 5.6)) - Math.atan(G.bullseyeSlope(d));
    assert.ok(sight > (5 * Math.PI) / 180, `a target ${d} m out is looked down on by more than 5 degrees`);
  }
  // (a rolling ball feels a fifth of the hill, and the grass brakes it with 0.14: below the bank it always comes to rest)
  for (let d = G.BULLSEYE_BANK_FOOT_M; d < 260; d++) assert.ok(G.bullseyeSlope(d) * 0.2 < 0.1);
}

console.log("targetGamesTest PASS (bullseye rings, a round, the hill)");

// Boss Battle: the actual game loop resolves displayed target zones before the body.
await (async () => {
  const previous = { window: globalThis.window, document: globalThis.document };
  const noop = () => {};
  const gl = new Proxy({}, { get: (o, k) => (k === "measureText" ? () => ({ width: 10 }) : k in o ? o[k] : () => gl), set: (o, k, v) => ((o[k] = v), true) });
  const canvas = () => ({ getContext: () => gl, style: {}, width: 0, height: 0 });
  const el = new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => "" : k === Symbol.iterator ? function* () {} : k === "length" ? 0 : k === "querySelector" || k === "getElementById" || k === "parentElement" ? () => null : k in o && k !== "name" ? o[k] : el), set: () => true, apply: () => el });
  globalThis.window = { innerWidth: 1600, innerHeight: 900, setTimeout: () => 0, clearTimeout: noop, addEventListener: noop, removeEventListener: noop };
  globalThis.document = new Proxy({}, { get: (_, k) => (k === "getElementById" || k === "querySelector" ? () => null : k === "createElement" ? (t) => (t === "canvas" ? canvas() : el) : el) });

  const profile = await import("../src/core/playerProfile.ts");
  const oldProfile = profile.getPlayerProfile();
  const setup = await import("../src/modes/fantasy/course/roundSetup.ts");
  const originalPlayers = setup.getRoundSetup().players;
  const party = await import("../src/core/party.ts");
  const originalCount = party.getParty().count;
  const { BossBattleMode, BOSS_DEFS } = await import("../src/modes/fantasy/BossBattleMode.ts");
  const { stepBall } = await import("../src/physics/golfBall.ts");
  const { planThrough } = await import("../src/physics/clickShot.ts");
  const { SwingBus } = await import("../src/core/events.ts");
  const { resolveBossSweep } = await import("../src/modes/fantasy/bossHit.ts");
  const random = Math.random;
  let seed = 158;
  Math.random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let mode;
  try {
    profile.setPlayerProfile("adult");
    const quiet = new Proxy({}, { get: () => noop });
    mode = new BossBattleMode({
      assets: {}, audio: quiet, renderer: {}, overlay: quiet,
      setHint: noop, setChoice: noop, showResults: noop, showStats: noop, switchMode: noop, enterWorld: noop,
      onPonyReward: noop, onPonySelect: noop, onTrainResults: noop,
    });
    mode.start();
    const counts = {};
    const failures = [];
    let exactEdges = 0;
    const launchAim = {};
    const tee = { x: 0, y: 0.14, z: 0 };
    let result = null;
    const clearBall = () => {
      mode.resetBallToTee();
      mode.roll = null;
      mode.activeTracer = null;
      result = null;
    };
    const originalImpact = mode.resolveImpact;
    mode.resolveImpact = (type, pos, zone) => {
      result = { type, zone: zone?.def.key ?? null, point: { x: pos.x, y: pos.y, z: pos.z } };
      mode.inFlight = false;
    };
    const record = (key, ok, label, actual, expected) => {
      counts[key] ??= { ok: 0, total: 0 };
      counts[key].total++;
      if (ok) counts[key].ok++;
      else failures.push(label + " => " + JSON.stringify(actual) + ", expected " + expected);
    };
    const capture = () => ({
      root: { x: mode.bossRoot.position.x, y: mode.bossRoot.position.y, z: mode.bossRoot.position.z },
      zones: mode.zones.map((z) => ({
        x: z.worldPos.x, y: z.worldPos.y, z: z.worldPos.z,
        r: z.outerRing.geometry.parameters.outerRadius * z.outerRing.scale.x,
      })),
    });

    for (const who of ["adult", "kids"]) {
      // Assistance now belongs to the seat. Deliberately oppose the old profile.
      profile.setPlayerProfile(who === "kids" ? "adult" : "kids");
      setup.setRoundPlayer(0, { assist: who === "kids" ? 3 : 1 });
      const kids = who === "kids";
      const scale = profile.getProfileForgiveness(who).hitRadiusScale;
      for (let bi = 0; bi < BOSS_DEFS.length; bi++) {
        const def = BOSS_DEFS[bi];
        mode.loadBoss(bi);
        clearBall();
        for (const phase of [1, 2, 3]) {
          mode.bossPhase = phase;
          for (let zi = 0; zi < def.zones.length; zi++) {
            clearBall();
            mode.flightHold = null;
            mode.activeZoneIndex = zi;
            mode.refreshZoneVisuals();
            for (const z of mode.zones) z.flashTimer = 0;
            Object.assign(mode.bossAi, {
              state: "prowl", stateTime: 0, stateDuration: 1000,
              patrolX: phase === 1 ? 0 : phase === 2 ? -4 : 4,
              patrolTargetX: phase === 3 ? -10 : 10,
              shieldActive: false, currentAttack: null,
            });
            mode.bossFlinch = 0;
            mode.elapsed = 2 + phase * 0.37 + zi * 0.19;
            mode.update(1 / 30);
            const initialFrame = capture();
            const saved = {
              elapsed: mode.elapsed,
              ai: structuredClone(mode.bossAi),
              root: mode.bossRoot.position.clone(),
              rotation: mode.bossRoot.rotation.clone(),
            };
            const restore = () => {
              clearBall();
              mode.flightHold = null;
              mode.elapsed = saved.elapsed;
              mode.bossAi = structuredClone(saved.ai);
              mode.bossFlinch = 0;
              mode.bossRoot.position.copy(saved.root);
              mode.bossRoot.rotation.copy(saved.rotation);
              mode.bossRoot.updateMatrixWorld(true);
              mode.zones.forEach((z, i) => {
                const f = initialFrame.zones[i];
                z.worldPos.set(f.x, f.y, f.z);
                z.previousWorldPos.copy(z.worldPos);
                z.group.position.copy(z.worldPos);
                z.outerRing.scale.setScalar(f.r / z.outerRing.geometry.parameters.outerRadius);
                z.innerRing.scale.copy(z.outerRing.scale);
              });
            };
            const bodyR = kids ? def.bodyRadius * 1.58 + 3.8 : def.bodyRadius + 1.4;

            const timelines = new Map();
            const timeline = (dt) => {
              if (!timelines.has(dt)) {
                restore();
                const frames = [];
                const n = dt === 0.05 ? 1 : Math.ceil(3 / dt);
                // Record the boss movement as it is during a shot, without firing a ball.
                const updateHold = mode.updateFlightHold;
                const previewBall = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, spin: { x: 0, y: 0, z: 0 }, airborne: true };
                mode.updateFlightHold = function (step) {
                  this.inFlight = true;
                  this.ballState = previewBall;
                  updateHold.call(this, step);
                  this.inFlight = false;
                  this.ballState = null;
                };
                try {
                  for (let i = 0; i < n; i++) {
                    mode.update(dt);
                    frames.push(capture());
                  }
                } finally {
                  delete mode.updateFlightHold;
                }
                restore();
                timelines.set(dt, frames);
              }
              return timelines.get(dt);
            };

            for (const speedMode of ["normal", "fast"]) {
              const dt = speedMode === "fast" ? 0.05 : 0.033;
              const frames = timeline(dt);
              const f0 = frames[0];
              let body = null;
              let gap = -Infinity;
              for (let x = -12; x <= 12; x += 2) {
                for (let y = 8; y <= def.bodyMaxY - 5; y += 2) {
                  const g = Math.min(...f0.zones.map((z) => Math.hypot(f0.root.x + x - z.x, y - z.y) - z.r * scale));
                  if (g > gap) {
                    gap = g;
                    body = { x, y };
                  }
                }
              }
              assert(body && gap > 3, def.id + ": has a body point away from all zones");

              // Check the boundary of every ring, preferring a direction towards the body.
              const z0 = f0.zones[zi];
              const boundary = 0.1; // metres inside or outside the hit edge
              let direction = null;
              let bestDirection = -Infinity;
              for (let k = 0; k < 32; k++) {
                const angle = (k / 32) * Math.PI * 2;
                const dx = Math.cos(angle), dy = Math.sin(angle);
                const outside = z0.r * scale + boundary;
                const x = z0.x + dx * outside;
                const y = z0.y + dy * outside;
                let separation = Infinity;
                f0.zones.forEach((z, j) => {
                  if (j === zi) return;
                  for (const d of [z0.r * scale - boundary, outside]) {
                    separation = Math.min(separation,
                      Math.hypot(z0.x + dx * d - z.x, z0.y + dy * d - z.y) - z.r * scale);
                  }
                });
                const onBody = Math.abs(x - f0.root.x) <= def.bodyRadius - 3 && y >= 3 && y <= def.bodyMaxY - 2;
                const score = (separation > 0.5 ? 1000 : 0) + (onBody ? 100 : 0) + Math.min(separation, 10);
                if (score > bestDirection) {
                  bestDirection = score;
                  direction = { dx, dy };
                }
              }

              const offset = (delta) => (f) => {
                const z = f.zones[zi];
                const d = z.r * scale + delta;
                return { x: z.x + direction.dx * d, y: z.y + direction.dy * d, z: z.z };
              };
              const cases = [
                { name: "zone", point: (f) => f.zones[zi], expected: "zone" },
                { name: "body", point: (f) => ({ x: f.root.x + body.x, y: body.y, z: f.root.z + 8 }), expected: "body" },
                { name: "miss", point: (f) => ({
                  x: f.root.x + (zi % 2 === 0 ? 1 : -1) * (bodyR + 36),
                  y: def.bodyCenterY, z: f.root.z + 8,
                }), expected: "miss" },
              ];
              assert(bestDirection >= 1000, def.id + ": boundary direction is separate from other zones");
              cases.push(
                { name: "inside", point: offset(-boundary), expected: "zone" },
                { name: "edge", point: offset(boundary), expected: "outside" },
              );

              for (const c of cases) {
                const label = [who, def.id, "phase " + phase, def.zones[zi].key, speedMode, c.name].join(" / ");
                let aim = { ...c.point(frames[0]) };
                let initial = null;
                let crossing = null;
                let best = null;
                let bestError = Infinity;
                let lastAim = null;
                let lastError = null;
                for (let iter = 0; iter < 30; iter++) {
                  if (speedMode === "normal") {
                    initial = structuredClone(planThrough(tee, { x: aim.x, y: aim.y, z: aim.z }, 90).ball);
                  } else {
                    // Start close enough to the front that one frame crosses the whole boss.
                    initial = null;
                    for (const speed of [1000, 1500, 2200, 3000, 5000]) {
                      const front = Math.max(frames[0].root.z + bodyR, ...frames[0].zones.map((z) => z.z)) + 5;
                      const portion = Math.max(0, 1 - (front - aim.z) / Math.max(1, -aim.z));
                      const start = {
                        x: aim.x * portion,
                        y: tee.y + (aim.y - tee.y) * portion,
                        z: front,
                      };
                      const dir = { x: aim.x - start.x, y: aim.y - start.y, z: aim.z - start.z };
                      const len = Math.hypot(dir.x, dir.y, dir.z);
                      const candidate = {
                        pos: start,
                        vel: { x: dir.x / len * speed, y: dir.y / len * speed, z: dir.z / len * speed },
                        spin: { x: 0, y: 0, z: 0 },
                        airborne: true,
                      };
                      const end = structuredClone(candidate);
                      stepBall(end, dt, -100);
                      if (end.pos.z < Math.min(frames[0].root.z - bodyR, aim.z - 5)) {
                        initial = candidate;
                        break;
                      }
                    }
                  }
                  assert(initial, label + ": test trajectory can reach the boss");
                  const b = structuredClone(initial);
                  crossing = null;
                  for (let i = 0; i < frames.length; i++) {
                    const before = { ...b.pos };
                    stepBall(b, dt, -100);
                    const target = c.point(frames[i]);
                    const previousTarget = c.point(i === 0 ? initialFrame : frames[i - 1]);
                    const beforeDelta = before.z - previousTarget.z;
                    const afterDelta = b.pos.z - target.z;
                    if (beforeDelta >= 0 && afterDelta <= 0) {
                      const fraction = beforeDelta / Math.max(1e-9, beforeDelta - afterDelta);
                      // Measure zone shots relative to the ring centre; the ring itself pulses.
                      const isRing = c.name === "zone" || c.name === "inside" || c.name === "edge";
                      const ref = isRing ? frames[i].zones[zi] : target;
                      const prevRef = isRing ? (i === 0 ? initialFrame : frames[i - 1]).zones[zi] : previousTarget;
                      crossing = {
                        frame: frames[i], index: i, target,
                        x: ref.x + (before.x - prevRef.x) * (1 - fraction) + (b.pos.x - ref.x) * fraction,
                        y: ref.y + (before.y - prevRef.y) * (1 - fraction) + (b.pos.y - ref.y) * fraction,
                        z: target.z,
                        end: { ...b.pos },
                      };
                      break;
                    }
                  }
                  assert(crossing, label + ": test trajectory reaches the target plane");
                  const ex = crossing.target.x - crossing.x;
                  const ey = crossing.target.y - crossing.y;
                  const error = Math.hypot(ex, ey);
                  if (error < bestError) {
                    bestError = error;
                    best = { initial, crossing };
                  }
                  if (error < 0.005) break;
                  const gain = iter < 6 ? 1 : 0.5;
                  let ax = aim.x + ex * gain;
                  let ay = aim.y + ey * gain;
                  if (iter >= 6 && lastAim) {
                    // Secant correction when the moving target makes simple correction oscillate.
                    const gx = (ex - lastError.x) / (aim.x - lastAim.x);
                    const gy = (ey - lastError.y) / (aim.y - lastAim.y);
                    if (Number.isFinite(gx) && gx < -0.2 && gx > -4) ax = aim.x - 0.8 * ex / gx;
                    if (Number.isFinite(gy) && gy < -0.2 && gy > -4) ay = aim.y - 0.8 * ey / gy;
                  }
                  lastAim = { x: aim.x, y: aim.y };
                  lastError = { x: ex, y: ey };
                  aim = { x: ax, y: ay, z: crossing.target.z };
                }
                initial = best.initial;
                crossing = best.crossing;
                if (c.name === "inside" || c.name === "edge") {
                  // Frame-to-frame movement makes exact distances hard to hit; verify the actual
                  // radial distance is on the intended side and within 20 cm of the edge.
                  const z = crossing.frame.zones[zi];
                  const signed = Math.hypot(crossing.x - z.x, crossing.y - z.y) - z.r * scale;
                  const margin = c.name === "inside" ? -signed : signed;
                  assert(margin >= 0.03 && margin <= 0.2,
                    label + ": boundary shot is " + signed.toFixed(3) + " m from the hit edge");
                } else if (c.name === "miss") {
                  const f = crossing.frame;
                  assert(Math.abs(crossing.x - f.root.x) > bodyR + 30, label + ": wide shot is beside the boss");
                  assert(f.zones.every((z) => Math.hypot(crossing.x - z.x, crossing.y - z.y) > z.r * scale + 10),
                    label + ": wide shot is away from every zone");
                } else {
                  assert(bestError < 0.03, label + ": test trajectory is aimed at its target " + bestError);
                }

                restore();
                mode.ballState = structuredClone(initial);
                mode.inFlight = true;
                mode.flightTime = 0;
                let used = 0;
                const maxFrames = Math.ceil(9 / dt);
                for (let i = 0; i < maxFrames && !result; i++) {
                  mode.update(dt);
                  used++;
                }
                let expectedKind = c.expected;
                if (expectedKind === "outside") {
                  // Independently sample whether this trajectory outside the ring touches the body.
                  const b = structuredClone(initial);
                  let touches = false;
                  for (let i = 0; i < Math.ceil(4 / dt) && !touches; i++) {
                    const before = { ...b.pos };
                    stepBall(b, dt, -100);
                    const f = i < frames.length ? frames[i] : frames[frames.length - 1];
                    // The body is checked at its position at the end of the frame.
                    // Fine sampling also finds narrow intersections with the body's side corners.
                    const samples = speedMode === "fast" ? 4000 : 100;
                    for (let k = 0; k <= samples; k++) {
                      const q = k / samples;
                      const x = before.x + (b.pos.x - before.x) * q - f.root.x;
                      const y = before.y + (b.pos.y - before.y) * q;
                      const z = before.z + (b.pos.z - before.z) * q - f.root.z;
                      const maxY = Math.max(0, f.root.y) + def.bodyMaxY + 4;
                      if (y >= 0 && y <= maxY &&
                          (x * x + z * z <= bodyR * bodyR ||
                           (Math.abs(x) <= bodyR && Math.abs(z) <= bodyR * 0.65))) {
                        touches = true;
                        break;
                      }
                    }
                    if (b.pos.z < f.root.z - bodyR - 5) break;
                  }
                  expectedKind = touches ? "body" : "miss";
                }
                const expected = expectedKind === "zone" ? "crit:" + def.zones[zi].key : expectedKind;
                const actual = result ? result.type + (result.zone ? ":" + result.zone : "") : "none";
                record(who + ":" + speedMode + ":" + c.name, actual === expected, label, result, expected);
                if (speedMode === "fast") {
                  if (expectedKind !== "miss") assert.equal(used, 1, label + ": fast shot resolves in one frame");
                  assert(crossing.end.z < frames[0].root.z - bodyR, label + ": fast shot crosses the entire boss in one frame");
                } else {
                  assert(used > 1, label + ": normal shot takes several frames");
                }
              }
              if (speedMode === "normal") {
                // The player aims at the ring seen at launch, without leading the boss.
                restore();
                const visible = initialFrame.zones[zi];
                // Launch through the game's normal shot handler to verify that it captures the visible targets.
                const bus = new SwingBus();
                bus.setGates(true, true);
                bus.onShot((e) => mode.onShot(e));
                assert(bus.emitShot({
                  speed: 0.62, direction: 0, loft: 0.28, source: "test", ballSpeedMs: 37.7, launchAngle: 0.156,
                  landAt: { x: visible.x, y: visible.y, z: visible.z },
                }));
                assert(mode.flightHold && mode.flightHold.ball === mode.ballState, def.id + ": launch holds the visible targets");
                mode.ballState = structuredClone(planThrough(tee, { x: visible.x, y: visible.y, z: visible.z }, 90).ball);
                mode.flightHold.ball = mode.ballState;
                mode.roll = null;
                mode.inFlight = true;
                mode.flightTime = 0;
                for (let i = 0; i < Math.ceil(9 / dt) && !result; i++) mode.update(dt);
                assert(result, def.id + ": shot aimed at the launch position resolves");
                for (const key of [who + ":phase" + phase, who + ":" + def.id + ":phase" + phase]) {
                  launchAim[key] ??= { intended: 0, otherZone: 0, body: 0, miss: 0 };
                  if (result.zone === def.zones[zi].key) launchAim[key].intended++;
                  else if (result.zone) launchAim[key].otherZone++;
                  else if (result.type === "body") launchAim[key].body++;
                  else launchAim[key].miss++;
                }

                // After impact the boss returns smoothly to its normal movement.
                if (bi === 0 && zi === 0) {
                  let last = capture();
                  for (let i = 0; i < 30; i++) {
                    mode.update(dt);
                    const now = capture();
                    for (let j = 0; j < now.zones.length; j++) {
                      const a = last.zones[j], b = now.zones[j];
                      const moved = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
                      assert(moved < 4, [who, def.id, "phase " + phase].join(" / ") + ": boss jumps after impact by " + moved.toFixed(2) + " m");
                    }
                    last = now;
                  }
                  assert.equal(mode.flightHold, null, "boss resumes normal movement after impact");
                }
              }
              if (speedMode === "normal") {
                // Exact mathematical edge and a point just beyond it, using the displayed radius.
                const z = initialFrame.zones[zi];
                const root = initialFrame.root;
                const r = z.r * scale;
                for (const delta of [-0.001, 0, 0.001]) {
                  const x = z.x + direction.dx * (r + delta);
                  const y = z.y + direction.dy * (r + delta);
                  const hit = resolveBossSweep(
                    { x, y, z: z.z + 1 },
                    { x, y, z: z.z - 1 },
                    [{ zone: zi, center: z, visibleRadius: z.r, active: true }],
                    { x: root.x, z: root.z, radius: bodyR, maxY: Math.max(0, root.y) + def.bodyMaxY + 4 },
                    scale,
                    { bodyPoint: null },
                  );
                  const isZone = hit !== null && hit.kind === "zone";
                  assert.equal(isZone, delta <= 0,
                    [who, def.id, "phase " + phase, def.zones[zi].key, "exact edge", delta].join(" / "));
                  exactEdges++;
                }
              }
            }

          }
        }
      }
    }
    const failed = failures.length;
    console.log("Boss Battle shots aimed at the ring visible at launch:");
    console.table(Object.fromEntries(Object.entries(launchAim).filter(([key]) => /^(adult|kids):phase[123]$/.test(key))));
    console.log("Boss Battle exact edge checks: " + exactEdges + " passed");
    console.log("Boss Battle hit resolution:");
    console.table(counts);
    const launchFailures = [];
    for (const [key, v] of Object.entries(launchAim)) {
      const total = v.intended + v.otherZone + v.body + v.miss;
      const required = key.startsWith("kids:") ? 0.95 : 0.85;
      if (v.intended / total < required) launchFailures.push(key + ": " + v.intended + "/" + total + " shots aimed at the launch position hit their zone");
    }
    assert.equal(failed, 0, failures.join(String.fromCharCode(10)) + String.fromCharCode(10) + failed + " failures");
    assert.deepEqual(launchFailures, []);

    // A player's assistance affects the flight, never boss HP, damage or another seat's misses.
    mode.resolveImpact = originalImpact;
    party.setPartyCount(2);
    setup.setRoundPlayer(0, { name: "Pro", assist: 1 });
    setup.setRoundPlayer(1, { name: "Junior", assist: 3 });
    mode.restart();
    const rewards = [];
    mode.ctx.reward = e => rewards.push(e);
    const hp = mode.bossMaxHp;
    assert.equal(hp, mode.bossDef.hpAdult);
    for (let turn = 0; turn < 6; turn++) {
      const seat = turn % 2;
      assert.equal(mode.activeSeat(), seat);
      mode.onShot({ speed: .15, ballSpeedMs: 10, loft: .2, launchAngle: .2, direction: 0, source: "hardware" });
      assert.equal(mode.shotBallSpeedMs > 10, seat === 1);
      assert.equal(!!mode.magnetTargetZone, turn === 5);
      profile.setPlayerProfile(seat ? "adult" : "kids");
      assert.equal(mode.inFlight, true);
      assert.equal(mode.juniorFlight, seat === 1);
      mode.resolveImpact(seat && turn < 5 ? "miss" : "body", mode.bossRoot.position.clone());
      assert.equal(rewards.at(-1).seat, seat);
      assert.equal(mode.activeSeat(), 1 - seat);
      clearBall();
    }
    assert.equal(mode.bossHp, hp - 4 * 65);
    assert.deepEqual(mode.players.map(p => [p.shots, p.damage]), [[3, 195], [3, 65]]);
    party.setPartyCount(3);
    mode.syncRoster();
    assert.equal(mode.players[1].damage, 65);
    assert.equal(mode.players[2].shots, 0);
    mode.restart();
    assert.equal(mode.activeSeat(), 0);
    assert.ok(mode.players.every(p => p.shots === 0 && p.damage === 0));
  } finally {
    mode?.dispose();
    Math.random = random;
    originalPlayers.forEach((player, i) => setup.setRoundPlayer(i, player));
    party.setPartyCount(originalCount);
    profile.setPlayerProfile(oldProfile);
    globalThis.window = previous.window;
    globalThis.document = previous.document;
  }
})();

// A legacy profile must never pick the distance or the scorer's assistance.
const { TargetGameMode } = await import("../src/modes/arena/TargetGameMode.ts");
const { setRoundPlayer } = await import("../src/modes/fantasy/course/roundSetup.ts");
const { setPlayerProfile } = await import("../src/core/playerProfile.ts");
const noop = () => {};
const audio = new Proxy({}, { get: () => noop });
let hint;
const mode = new TargetGameMode({ audio, showResults: noop, showStats: noop, setChoice: noop, setHint: h => { hint = h; } });
for (const [legacy, assist] of [["kids", 1], ["adult", 3]]) {
  setPlayerProfile(legacy);
  setRoundPlayer(0, { assist });
  mode.start();
  assert(mode.players.every(p => p.targetM === null));
  mode.resolveBullseye(42, 0);
  mode.announce();
  assert.match(hint, /42 m.*1.*5/);
  mode.kidsMissStreak[0] = 2;
  mode.phase = "ready";
  mode.onShot({ speed: .5, direction: 0, loft: .2 });
  setRoundPlayer(0, { assist: assist === 1 ? 3 : 1 });
  mode.resolveBullseye(100, 0);
  assert.equal(mode.players[0].points > 0, assist === 3, "use the seat at launch");
}
mode.dispose();
console.log("Bullseye shared target setup and assistance at launch OK");
