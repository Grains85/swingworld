// The rules of Bullseye.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const G = await import("../src/modes/arena/targetGames.ts");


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
  const { BossBattleMode, BOSS_DEFS } = await import("../src/modes/fantasy/BossBattleMode.ts");
  const { stepBall } = await import("../src/physics/golfBall.ts");
  const { planThrough } = await import("../src/physics/clickShot.ts");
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
    const tee = { x: 0, y: 0.14, z: 0 };
    let result = null;
    const clearBall = () => {
      mode.resetBallToTee();
      mode.roll = null;
      mode.activeTracer = null;
      result = null;
    };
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
      profile.setPlayerProfile(who);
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
            const saved = { elapsed: mode.elapsed, ai: structuredClone(mode.bossAi) };
            const restore = () => {
              clearBall();
              mode.elapsed = saved.elapsed;
              mode.bossAi = structuredClone(saved.ai);
              mode.bossFlinch = 0;
            };
            const bodyR = kids ? def.bodyRadius * 1.58 + 3.8 : def.bodyRadius + 1.4;

            const timelines = new Map();
            const timeline = (dt) => {
              if (!timelines.has(dt)) {
                restore();
                const frames = [];
                const n = dt === 0.05 ? 1 : Math.ceil(3 / dt);
                for (let i = 0; i < n; i++) {
                  mode.update(dt);
                  frames.push(capture());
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

              // Choose a direction inside the body for checking the ring boundary.
              const z0 = f0.zones[zi];
              let direction = null;
              let bestDirection = -Infinity;
              for (let k = 0; k < 16; k++) {
                const angle = (k / 16) * Math.PI * 2;
                const dx = Math.cos(angle), dy = Math.sin(angle);
                const x = z0.x + dx * z0.r * 1.6;
                const y = z0.y + dy * z0.r * 1.6;
                if (Math.abs(x - f0.root.x) > def.bodyRadius - 3 || y < 3 || y > def.bodyMaxY - 2) continue;
                // Dragon wings are outside the body, so search fallback directions separately.
                const separation = Math.min(...f0.zones.flatMap((z, j) =>
                  j === zi ? [] : [Math.hypot(x - z.x, y - z.y) - z.r * scale,
                    Math.hypot(z0.x + dx * z0.r * 1.2 - z.x, z0.y + dy * z0.r * 1.2 - z.y) - z.r * scale]));
                if (separation > bestDirection) {
                  bestDirection = separation;
                  direction = { dx, dy };
                }
              }

              const offset = (factor) => (f) => {
                const z = f.zones[zi];
                return { x: z.x + direction.dx * z.r * factor, y: z.y + direction.dy * z.r * factor, z: z.z };
              };
              const cases = [
                { name: "zone", point: (f) => f.zones[zi], expected: "zone" },
                { name: "body", point: (f) => ({ x: f.root.x + body.x, y: body.y, z: f.root.z + 8 }), expected: "body" },
                { name: "miss", point: (f) => ({
                  x: f.root.x + (zi % 2 === 0 ? 1 : -1) * (bodyR + 36),
                  y: def.bodyCenterY, z: f.root.z + 8,
                }), expected: "miss" },
              ];
              if (direction && bestDirection > 0.5) {
                cases.push(
                  { name: "inside", point: offset(0.85), expected: "zone" },
                  { name: "edge", point: offset(1.2), expected: kids ? "zone" : "body" },
                );
              }

              for (const c of cases) {
                const label = [who, def.id, "phase " + phase, def.zones[zi].key, speedMode, c.name].join(" / ");
                let aim = { ...c.point(frames[0]) };
                let initial = null;
                let crossing = null;
                let best = null;
                let bestError = Infinity;
                for (let iter = 0; iter < 20; iter++) {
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
                      crossing = {
                        frame: frames[i], index: i, target,
                        x: target.x + (before.x - previousTarget.x) * (1 - fraction) + (b.pos.x - target.x) * fraction,
                        y: target.y + (before.y - previousTarget.y) * (1 - fraction) + (b.pos.y - target.y) * fraction,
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
                  aim = { x: aim.x + ex * gain, y: aim.y + ey * gain, z: crossing.target.z };
                }
                initial = best.initial;
                crossing = best.crossing;
                assert(
                  bestError < (c.name === "miss" ? 3 : 0.15),
                  label + ": test trajectory is aimed at its target",
                );

                restore();
                mode.ballState = structuredClone(initial);
                mode.inFlight = true;
                mode.flightTime = 0;
                let used = 0;
                for (let i = 0; i < frames.length && !result; i++) {
                  mode.update(dt);
                  used++;
                }
                const expected = c.expected === "zone" ? "crit:" + def.zones[zi].key : c.expected;
                const actual = result ? result.type + (result.zone ? ":" + result.zone : "") : "none";
                record(who + ":" + speedMode + ":" + c.name, actual === expected, label, result, expected);
                if (speedMode === "fast") {
                  assert.equal(used, 1, label + ": fast shot resolves in one frame");
                  assert(crossing.end.z < frames[0].root.z - bodyR, label + ": fast shot crosses the entire boss in one frame");
                } else {
                  assert(used > 1, label + ": normal shot takes several frames");
                }
              }
            }

          }
        }
      }
    }
    const failed = failures.length;
    console.log("Boss Battle hit resolution:");
    console.table(counts);
    assert.equal(failed, 0, failures.slice(0, 30).join(String.fromCharCode(10)) + String.fromCharCode(10) + failed + " failures");
  } finally {
    mode?.dispose();
    Math.random = random;
    profile.setPlayerProfile(oldProfile);
    globalThis.window = previous.window;
    globalThis.document = previous.document;
  }
})();
