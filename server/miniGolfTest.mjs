// Minigolf's rules (src/modes/arena/minigolf): the nine holes can be played and stay inside their
// borders, what stands in the way does what it should, the Barn help helps without doing it all, and
// the card, the turns and the names of the scores.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const P = await import("../src/modes/arena/minigolf/physics.ts");
const { HOLES, MILL, BRIDGE, CAROUSEL, bridgeUp } = await import("../src/modes/arena/minigolf/holes.ts");
const R = await import("../src/modes/arena/minigolf/round.ts");
const hole = (id) => HOLES.find((h) => h.id === id);

// A short uphill click can reach the target, then roll back. Simulate a
// budget ending after four trials so the full sweep cannot mask a bad fallback.
{
  const { solveClickPutt } = await import("../src/modes/arena/minigolf/clickPutt.ts");
  const h = hole("hills");
  const x = 0.488824, z = -2.403439;
  const clock = globalThis.performance;
  let ms = 0, shot;
  try {
    globalThis.performance = { now: () => (ms += 6) };
    shot = solveClickPutt(h, 0, 0, x, z, 0, false);
  } finally {
    globalThis.performance = clock;
  }
  const end = P.tryShot(h, 0, 0, shot.heading, shot.speed, 0);
  assert.equal(end.state, "rest");
  assert.ok(Math.hypot(end.x - x, end.z - z) <= 0.3, "hills: hold the slope within the click budget");
}

// The first two low-power probes used to stop short when the search timed out.
{
  const { solveClickPutt } = await import("../src/modes/arena/minigolf/clickPutt.ts");
  const h = hole("lighthouse"), target = h.pipes[1], now = 133 / 60;
  const clock = globalThis.performance;
  let ms = 0, shot;
  try {
    globalThis.performance = { now: () => (ms += 10) };
    shot = solveClickPutt(h, 0, 0, target.x, target.z, now, false);
  } finally {
    globalThis.performance = clock;
  }
  let entered = -1;
  P.tryShot(h, 0, 0, shot.heading, shot.speed, now, P.CUP, (b) => {
    if (b.state === "pipe" && entered < 0) entered = b.pipe;
  });
  assert.equal(entered, 1, "lighthouse: enter the selected tunnel within two trials");
}

// 1. Nine holes, each its own; tee and cup on the felt, the way to the cup marked out
assert.equal(HOLES.length, 9);
assert.equal(new Set(HOLES.map((h) => h.id)).size, 9);
for (const h of HOLES) {
  assert.ok(P.insideAny(h.outlines, 0, 0), h.id + ": the tee is on the felt");
  assert.ok(P.insideAny(h.outlines, ...h.cup), h.id + ": the cup is on the felt");
  assert.deepEqual([...h.route.at(-1)], [...h.cup], h.id + ": the way ends at the cup");
  assert.ok(h.par === 2 || h.par === 3);
  assert.ok(h.name.every(Boolean) && h.tip.every(Boolean), h.id + ": named in both languages");
  const { to } = P.nextTarget(h, 0, 0);
  assert.ok(Math.cos(P.headingTo(0, 0, to)) > 0.7, h.id + ": from the tee the way is forward");
  assert.equal(h.movers(1).length, h.movers(2.7).length, h.id + ": as many moving parts at any time");
}

// 2. Whatever is hit, the ball comes to an end inside the borders, soon enough, and every hole can be holed in one
for (const h of HOLES) {
  let aces = 0;
  for (let a = -0.4; a <= 0.401; a += 0.04) {
    for (let v = 1; v <= P.MAX_SPEED; v += 0.5) {
      for (const now of [0, 2.1]) {
        const o = P.tryShot(h, 0, 0, a, v, now);
        assert.ok(Number.isFinite(o.x) && Number.isFinite(o.z), h.id + ": a real place");
        assert.ok(P.insideAny(h.outlines, o.x, o.z), `${h.id}: inside the borders (${a.toFixed(2)}, ${v})`);
        assert.ok(o.t < 20, `${h.id}: over in time (${o.t.toFixed(1)} s)`);
        if (o.state === "hole") aces++;
      }
    }
  }
  if (h.id !== "carousel" && h.id !== "pinball") assert.ok(aces > 0, h.id + ": a hole in one is possible");
}

// 3. The same shot at the same moment goes the same way (the line shown is the line rolled)
for (const h of HOLES) assert.deepEqual(P.tryShot(h, 0, 0, 0.07, 6.3, 1.3), P.tryShot(h, 0, 0, 0.07, 6.3, 1.3));

// 4. A putt rolls as far as its speed says, and the felt speed keeps a putt's measure and holds a full swing back
{
  const o = P.tryShot(hole("windmill"), 0, 0, 0, 3);
  assert.ok(Math.abs(-o.z - 9 / (2 * P.FRICTION)) < 0.15, "3 u/s rolls v2 / 2a");
  assert.ok(Math.abs(P.feltSpeed(2) - 3.4) < 1e-9);
  for (let ms = 0; ms < 80; ms++) assert.ok(P.feltSpeed(ms + 1) >= P.feltSpeed(ms) && P.feltSpeed(ms + 1) <= P.MAX_SPEED);
}

// 5. What each hole is about
{
  const mill = hole("windmill");
  // The widest ledge is the octagonal balcony, turned by pi/8.
  const ledgeFront = -7.6 + 1.62 * Math.cos(Math.PI / 8);
  assert.ok(MILL.z - 0.035 > ledgeFront + 0.1, "spars clear the balcony throughout rotation");
  assert.equal(mill.movers(0)[0].az, MILL.z);
  const ends = new Set();
  for (let t = 0; t < 2.2; t += 0.1) ends.add(P.tryShot(mill, 0, 0, 0, 5.4, t).z < -8);
  assert.equal(ends.size, 2, "the sails let some balls through and stop others");

  const castle = hole("castle");
  assert.equal(bridgeUp(1), 0);
  assert.equal(bridgeUp(BRIDGE.down + BRIDGE.move + 0.1), 1);
  const reaches = (now) => {
    let far = 0;
    P.tryShot(castle, 0, 0, 0, 7.5, now, P.CUP, (b) => (far = Math.min(far, b.z)));
    return far;
  };
  assert.ok(reaches(0) < BRIDGE.to, "over the bridge while it lies down");
  assert.ok(reaches(BRIDGE.down) > BRIDGE.from - 0.01, "stopped by it when it stands");
  assert.equal(P.tryShot(castle, 0, 0, 0.17, 7.5, 0).state, "water", "beside it is the moat");

  const jump = hole("jump");
  assert.ok(P.tryShot(jump, 0, 0, 0, 4, 0).z > -6, "too soft: back down the ramp");
  assert.equal(P.tryShot(jump, 0, 0, 0, 5.4, 0).state, "water", "not quite enough: the river");
  assert.notEqual(P.tryShot(jump, 0, 0, 0, 7, 0).state, "water", "enough: across");

  let looped = false;
  P.tryShot(hole("loop"), 0, 0, 0, 5, 0, P.CUP, (b) => (looped ||= b.state === "loop" && b.y > 2));
  assert.ok(looped, "over the arrows and round the loop");
  let piped = false;
  P.tryShot(hole("lighthouse"), 0, 0, 0.02, 6.4, 0, P.CUP, (b) => (piped ||= b.state === "pipe"));
  assert.ok(piped, "into a pipe");

  assert.notEqual(P.tryShot(hole("volcano"), 0, 0, 0, 4.6, 0).state, "hole", "a soft putt rolls back down the volcano");
  for (let k = 0; k < 40; k++) {
    const o = P.tryShot(hole("carousel"), 0, 0, (k - 20) * 0.02, 3 + (k % 7), k * 0.3);
    if (o.state === "rest") assert.ok(Math.hypot(o.x, o.z - CAROUSEL.z) > CAROUSEL.outer, "no ball is left where the horses come round");
  }
}

// 6. The Barn help: its line and its nudge get round in fewer strokes than the same swings without them, but not in one each
{
  const play = (help) => {
    let sum = 0;
    let seed = 4711;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const h of HOLES) {
      for (let n = 0; n < 5; n++) {
        let [x, z, t, s] = [0, 0, n * 1.7, 0];
        const cup = help ? P.KIDS_CUP : P.CUP;
        while (s < R.MAX_STROKES) {
          s++;
          const line = help ? P.goodLine(h, x, z, t, cup) : P.headingTo(x, z, P.nextTarget(h, x, z).to);
          const left = P.nextTarget(h, x, z).left;
          let shot = { heading: line + (r() - 0.5) * 0.3, speed: Math.min(P.MAX_SPEED, Math.sqrt(2.1 * (left + 4)) * (0.75 + r() * 0.6)) };
          if (help) shot = P.helped(h, x, z, shot.heading, shot.speed, t, cup, { turn: 0.045, pace: 0.1 });
          const o = P.tryShot(h, x, z, shot.heading, shot.speed, t, cup);
          t += o.t + 2;
          if (o.state === "hole") break;
          if (o.state === "rest") [x, z] = [o.x, o.z];
        }
        sum += s;
      }
    }
    return sum / 5;
  };
  const alone = play(false);
  const kids = play(true);
  assert.ok(kids < alone - 2, `helped ${kids} strokes against ${alone}`);
  assert.ok(kids > 13, `still a game (${kids})`);
}

// 7. The round: turns, the water, the most a hole can cost, the card
{
  const r = R.newRound(3, 9);
  R.toHole(r, 0);
  assert.equal(r.active, 0);
  R.shotEnded(r, "rest", 1, -4, true);
  assert.deepEqual([r.seats[0].x, r.seats[0].z, r.seats[0].strokes], [1, -4, 1]);
  assert.equal((r.active = R.nextUp(r)), 1);
  R.shotEnded(r, "hole", 0, -12, true);
  assert.equal(r.card[1][0], 1);
  assert.equal((r.active = R.nextUp(r)), 2);
  R.shotEnded(r, "water", 9, 9, true);
  assert.deepEqual([r.seats[2].x, r.seats[2].z, r.seats[2].strokes], [0, 0, 2], "the water: back, and a stroke more");
  R.shotEnded(r, "water", 9, 9, false);
  assert.equal(r.seats[2].strokes, 3, "no extra stroke for the family levels");
  assert.equal((r.active = R.nextUp(r)), 0, "the one who has holed out is passed over");
  for (let i = 0; i < 6; i++) R.shotEnded(r, "rest", 0, -1, true);
  assert.equal(r.card[0][0], R.MAX_STROKES);
  r.active = 2;
  R.shotEnded(r, "hole", 0, 0, true);
  assert.equal(R.nextUp(r), -1);
  R.toHole(r, 1);
  assert.equal(r.active, 1, "the honour goes round");
  assert.equal(r.card[1][0], 1, "what is played stands");
  assert.deepEqual(R.leaders([[2, 3], [1, 3], [4, 0]]), [1, 2]);
  assert.equal(R.toPar([1, 3, 0], [2, 2, 3]), 0);
  assert.equal(R.parText(-2), "\u22122");
  assert.equal(R.scoreName(1, 3, true)[0], "PÅ ETT SLAG!");
  assert.equal(R.scoreName(2, 3, true)[0], "BIRDIE!");
  assert.ok(R.coinsFor(1, 2, true) > R.coinsFor(2, 2, true));
  assert.equal(R.coinsFor(7, 2, false), 0);
}

// 8. The Sunshine nine: sound, contained, the moving parts keep time, and every hole can be finished
{
  const { SUNSHINE_HOLES, SUNSHINE_LOOKS } = await import("../src/modes/arena/minigolf/sunshine.ts");
  assert.equal(SUNSHINE_HOLES.length, 9);
  assert.equal(new Set([...HOLES, ...SUNSHINE_HOLES].map((h) => h.id)).size, 18);
  for (const h of SUNSHINE_HOLES) {
    const look = SUNSHINE_LOOKS[h.id];
    assert.equal(look.islands.length, h.islands.length, h.id + ": every island has a look");
    assert.equal(look.bumpers.length, h.bumpers.length, h.id + ": every bumper has a look");
    assert.ok(P.insideAny(h.outlines, 0, 0) && P.insideAny(h.outlines, ...h.cup), h.id + ": tee and cup on the felt");
    assert.deepEqual([...h.route.at(-1)], [...h.cup], h.id + ": the way ends at the cup");
    assert.ok(h.name.every(Boolean) && h.tip.every(Boolean));
    assert.equal(h.movers(1).length, h.movers(5).length, h.id + ": as many moving parts at any time");
    for (let a = -0.4; a <= 0.401; a += 0.08) {
      for (let v = 1; v <= P.MAX_SPEED; v += 0.7) {
        for (const now of [0, 3.3]) {
          const o = P.tryShot(h, 0, 0, a, v, now);
          assert.ok(Number.isFinite(o.x) && Number.isFinite(o.z), h.id + ": a real place");
          assert.ok(P.insideAny(h.outlines, o.x, o.z), `${h.id}: inside the borders (${a.toFixed(2)}, ${v})`);
          assert.ok(o.t < 20, `${h.id}: over in time (${o.t.toFixed(1)} s)`);
        }
      }
    }
    assert.deepEqual(P.tryShot(h, 0, 0, 0.07, 6.3, 1.3), P.tryShot(h, 0, 0, 0.07, 6.3, 1.3));
    let done = false;
    for (let n = 0; n < 8 && !done; n++) {
      let [x, z, t] = [0, 0, n * 1.3];
      for (let s = 0; s < R.MAX_STROKES && !done; s++) {
        const line = P.goodLine(h, x, z, t, P.KIDS_CUP);
        const speed = Math.min(P.MAX_SPEED, Math.sqrt(2.1 * (P.nextTarget(h, x, z).left + 2)) * (0.85 + 0.05 * ((n + s) % 7)));
        const shot = P.helped(h, x, z, line, speed, t, P.KIDS_CUP, { turn: 0.32, pace: 0.5 });
        const o = P.tryShot(h, x, z, shot.heading, shot.speed, t, P.KIDS_CUP);
        t += o.t + 2;
        done = o.state === "hole";
        if (o.state === "rest") [x, z] = [o.x, o.z];
      }
    }
    assert.ok(done, h.id + ": can be finished");
  }
  const mill = SUNSHINE_HOLES.find((h) => h.id === "sun-cinnamon-mill");
  const blocked = (t) => mill.movers(t).some((b) => b.ax < 90 && Math.min(b.ax, b.bx) - b.r <= 0 && Math.max(b.ax, b.bx) + b.r >= 0);
  assert.ok(mill.movers(1).some((b) => b.ax < 90), "the sails close the mill at first");
  assert.ok(blocked(1.25), "a sail hangs straight across the middle");
  for (const t of [2.6, 3, 4, 6.9]) assert.ok(mill.movers(t).every((b) => b.ax >= 90), "the sails leave the opening clear");
  let hits = 0;
  let passes = 0;
  for (const t of [0.9, 3.5]) {
    const o = P.tryShot(mill, 0, -5.3, 0, 4.2, t);
    if (t < 2) { if (o.z > -6) hits++; }
    else if (o.z < -6.2) passes++;
  }
  assert.equal(hits, 1, "closed sails stop the ball");
  assert.equal(passes, 1, "open sails let the ball through");
  const canal = SUNSHINE_HOLES.find((h) => h.id === "sun-otter-canal");
  assert.ok(Math.abs(canal.movers(4)[0].ax - canal.movers(0)[0].ax - 1.4) < 1e-9, "the ferry crosses");
}


// Inspect the rendered vertices as well as the shot rules. The axle alone
// is intended to pass through the rotating assembly.
{
  const { Box3 } = await import("three");
  const { buildHoleStage } = await import("../src/modes/arena/minigolf/stage.ts");
  const { SUNSHINE_HOLES, SUNSHINE_LOOKS } = await import("../src/modes/arena/minigolf/sunshine.ts");
  const cinnamon = SUNSHINE_HOLES.find(h => h.id === "sun-cinnamon-mill");
  const original = globalThis.document;
  globalThis.document = {createElement: () => ({ getContext: () => null })};
  try {
    for (const [h, name, period] of [
      [hole("windmill"), "mill-sails", 2*Math.PI/MILL.speed],
      [cinnamon, "sunshine-mill-sails", 4*SUNSHINE_LOOKS[cinnamon.id].movers[0].motion.period],
    ]) {
      const stage = buildHoleStage(h, 1);
      const sails = stage.group.getObjectByName(name);
      assert(sails);
      stage.group.updateMatrixWorld(true);
      const building = new Box3();
      for (const part of sails.parent.children) {
        if (part !== sails && part.name !== "mill-axle") building.expandByObject(part, true);
      }
      const sweep = new Box3();
      for (let i=0; i<=360; i++) {
        const t = i*period/360;
        stage.update(t,t,period/360);
        sails.updateMatrixWorld(true);
        sweep.expandByObject(sails, true);
      }
      const gap = sweep.min.z - building.max.z;
      console.log(h.id, "sail clearance (m)", gap.toFixed(3));
      assert(gap > .005 && sweep.min.y > 0, h.id + " sails clear the building and turf");
      stage.dispose();
    }
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
}
console.log("miniGolfTest: ok");
