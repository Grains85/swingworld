// Special balls: the catalogue, what a ball changes as it leaves the club, and how they are won and played.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { SPECIAL_BALLS, SPECIAL_BALL_ORDER, SPECIAL_MAX_BALL_MS, specialBall, applySpecialBallToShot } = await import("../src/core/specialBalls.ts");
const { noteSwing, noteHit, takeBall, ballsOf, playerAtSeat, BALL_CAP, resetPlayersForTest } = await import("../src/core/players.ts");

// 1. The catalogue
assert.deepEqual([...SPECIAL_BALL_ORDER].sort(), Object.keys(SPECIAL_BALLS).sort(), "every ball can be won");
for (const [id, b] of Object.entries(SPECIAL_BALLS)) {
  assert.equal(b.id, id);
  assert.ok(b.sv && b.en && b.svNote && b.enNote && b.icon, id + " has a name, a note and an icon");
  const does = [b.speedScale, b.gravityScale, b.curveKeep, b.waterSkips, b.magnet, b.ghost, b.sticky, b.coins].filter((v) => v !== undefined);
  assert.ok(does.length >= 1, id + " does something");
}
assert.equal(specialBall("rocket").id, "rocket");
assert.equal(specialBall("nonsense"), null);
assert.equal(specialBall("toString"), null, "only the catalogue's own entries");
assert.equal(specialBall(null), null);

// 2. What a ball changes as it leaves the club
{
  const shot = { speed: 0.6, direction: 0.3, loft: 0.4, source: "hardware", at: 1, side: "right", ballSpeedMs: 40, launchAngle: 0.25, sidespinRpm: 900, backspinRpm: 3000, totalDistance: 120 };
  const rocket = applySpecialBallToShot(shot, SPECIAL_BALLS.rocket);
  assert.ok(Math.abs(rocket.ballSpeedMs - 56) < 1e-9, "a Rocket leaves 1.4 times as fast");
  assert.equal(rocket.totalDistance, undefined, "the launch monitor's distance is no longer the ball's");
  assert.equal(rocket.direction, 0.3, "and on the line it was struck on");
  assert.equal(applySpecialBallToShot({ ...shot, ballSpeedMs: 80 }, SPECIAL_BALLS.rocket).ballSpeedMs, SPECIAL_MAX_BALL_MS, "never past the cap");
  assert.equal(applySpecialBallToShot({ ...shot, ballSpeedMs: 95 }, SPECIAL_BALLS.rocket).ballSpeedMs, 95, "and never slower than it was struck");
  const laser = applySpecialBallToShot(shot, SPECIAL_BALLS.laser);
  assert.ok(Math.abs(laser.direction - 0.045) < 1e-9 && Math.abs(laser.sidespinRpm - 135) < 1e-9, "a Laser keeps 15 % of the curve");
  assert.equal(laser.side, "straight");
  assert.equal(laser.ballSpeedMs, 40);
  for (const id of ["feather", "skipper", "magnet", "ghost", "sticky", "gold"]) {
    assert.deepEqual(applySpecialBallToShot(shot, SPECIAL_BALLS[id]), shot, id + " changes nothing at the club (it acts in flight)");
  }
  assert.deepEqual(shot.direction, 0.3, "the swing itself is left as it was");
}

// 3. Won with every new sticker and rank, in order; played first in, first out; no more than a bagful
{
  resetPlayersForTest();
  assert.deepEqual(ballsOf(0), []);
  assert.equal(takeBall(0), null);
  const first = noteSwing(0, "train", undefined);
  assert.deepEqual(first.stickers.map((s) => s.id), ["first-swing"]);
  assert.deepEqual(first.balls, [SPECIAL_BALL_ORDER[0]], "the first sticker brings the first ball");
  const plain = noteSwing(0, "train", undefined);
  assert.deepEqual(plain.balls, [], "a swing that brings nothing new brings no ball");
  noteHit(0, true);
  noteHit(0, true);
  const third = noteHit(0, true);
  assert.ok(third.stickers.some((s) => s.id === "streak-3"));
  assert.equal(third.balls.length, third.stickers.length + (third.levelUp ? 1 : 0));
  assert.deepEqual(ballsOf(0).slice(0, 2), [SPECIAL_BALL_ORDER[0], SPECIAL_BALL_ORDER[1]]);
  assert.equal(takeBall(0), SPECIAL_BALL_ORDER[0], "first won, first played");
  assert.equal(ballsOf(0)[0], SPECIAL_BALL_ORDER[1]);
  // many stickers at once (ten different games, a hundred swings ...): the bag holds BALL_CAP
  for (let i = 0; i < 120; i++) noteSwing(0, "game-" + (i % 22), undefined);
  assert.ok(ballsOf(0).length <= BALL_CAP, "a bag holds " + BALL_CAP);
  assert.ok(playerAtSeat(0).ballsWon >= ballsOf(0).length);
  let taken = 0;
  while (takeBall(0) !== null) taken++;
  assert.ok(taken >= 1 && taken <= BALL_CAP);
  assert.deepEqual(ballsOf(0), []);
  assert.deepEqual(ballsOf(1), [], "another seat's bag is its own");
}

console.log("specialBallsTest PASS (catalogue, at the club, won and played)", { balls: SPECIAL_BALL_ORDER.length });
