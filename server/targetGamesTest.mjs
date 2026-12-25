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
