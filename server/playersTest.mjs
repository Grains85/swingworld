// Saved players: the reference speed learnt from three swings, what a calibrated swing is played as,
// coins, stickers, ranks, and that all of it is still there after a restart.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+(\?.*)?$/.test(id) ? id + ".ts" : id, context);
  },
});

// a browser's storage, so that saving and loading are the real thing
const disk = new Map();
globalThis.window = {
  location: { search: "" },
  localStorage: {
    getItem: (k) => (disk.has(k) ? disk.get(k) : null),
    setItem: (k, v) => void disk.set(k, String(v)),
    removeItem: (k) => void disk.delete(k),
  },
};

const players = await import("../src/core/players.ts");
const { setRoundPlayer } = await import("../src/modes/fantasy/course/roundSetup.ts");
const { applyPlayerProfileToShot } = await import("../src/core/playerProfile.ts");
const {
  personalBallSpeedMs, targetSpeedMs, personalScaleFor, noteSwing, noteHit, awardCoins, playerAtSeat, playerIdFor,
  levelFor, nextLevel, listPlayers, resetCalibration, DEFAULT_TARGET_MS, MAX_TARGET_MS, MAX_PLAYED_MS, MAX_SCALE,
  SWINGS_TO_CALIBRATE, COINS_PER_SWING, COINS_PER_HIT, COINS_PER_STICKER, STICKERS, LEVELS,
} = players;

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// 1. What a calibrated swing is played as
{
  // a five-year-old whose good swing leaves at 12 m/s (about 15 m), beside a grown-up at 60 m/s (about 200 m)
  near(personalBallSpeedMs(12, 12, 60), 60, 1e-9, "the child's own swing is played as the grown-up's");
  near(personalBallSpeedMs(6, 12, 60), 6 * (1 + 4 * (((0.5 - 0.25) / 0.35) ** 2) * (3 - 2 * ((0.5 - 0.25) / 0.35))), 1e-9, "a half swing is helped by less");
  assert.equal(personalBallSpeedMs(2.5, 12, 60), 2.5, "a tap (under a quarter of the player's swing) is the tap that was hit");
  assert.equal(personalBallSpeedMs(60, 60, 60), 60, "the hardest hitter is played as measured");
  assert.equal(personalBallSpeedMs(45, 70, 60), 45, "a player above the target is played as measured");
  assert.equal(personalBallSpeedMs(30, null, 60), 30, "no reference: as measured");
  assert.ok(personalBallSpeedMs(16, 12, 60) > 60 && personalBallSpeedMs(16, 12, 60) <= 75, "a swing harder than the reference goes farther, by less");
  near(personalBallSpeedMs(30, 12, 60), 75, 1e-9, "... and no farther than a quarter past the target");
  near(personalBallSpeedMs(5, 5, 60), 5 * MAX_SCALE, 1e-9, "the lift stops at MAX_SCALE");
  // never slower than measured, never falling as the measured speed rises, never past the cap unless measured so
  for (const [ref, target] of [[12, 60], [8, 50], [30, 50], [45, 72], [5, 50], [20, 21]]) {
    let prev = 0;
    for (let v = 0.2; v <= 100; v += 0.2) {
      const played = personalBallSpeedMs(v, ref, target);
      assert.ok(played >= v - 1e-9, `never slower than measured (${v} @ ${ref}/${target})`);
      assert.ok(played >= prev - 1e-9, `never falls as the swing gets harder (${v} @ ${ref}/${target}: ${played} < ${prev})`);
      assert.ok(played <= Math.max(v, MAX_PLAYED_MS) + 1e-9, `never past the cap (${v} @ ${ref}/${target})`);
      prev = played;
    }
  }
}

// 2. Three measured swings set the reference; it then follows the player's full swings
{
  setRoundPlayer(0, { name: "Alva" });
  assert.equal(playerIdFor(" ALVA ", 0), "name:alva");
  assert.equal(playerIdFor("", 2), "seat-3");
  assert.equal(personalScaleFor(0, 1), null, "not measured yet");
  let out = noteSwing(0, "pony", 11);
  assert.equal(out.calibrated, false);
  assert.equal(out.swingsToCalibrate, SWINGS_TO_CALIBRATE - 1);
  out = noteSwing(0, "pony", 2); // a tap: not a swing
  assert.equal(out.swingsToCalibrate, SWINGS_TO_CALIBRATE - 1, "a tap is not measured");
  out = noteSwing(0, "pony", undefined); // a keyboard shot
  assert.equal(out.swingsToCalibrate, SWINGS_TO_CALIBRATE - 1, "a test shot is not measured");
  out = noteSwing(0, "pony", 14);
  out = noteSwing(0, "pony", 12);
  assert.equal(out.calibrated, true, "the third measured swing sets the reference");
  assert.equal(out.swingsToCalibrate, 0);
  assert.equal(playerAtSeat(0).referenceBallSpeedMs, 12, "the reference is a good swing of theirs (the middle of three)");
  assert.ok(out.stickers.some((s) => s.id === "calibrated"));
  assert.deepEqual(personalScaleFor(0, 1), { referenceMs: 12, targetMs: DEFAULT_TARGET_MS });

  // a soft shot on purpose does not pull the reference down
  noteSwing(0, "pony", 4.2);
  assert.equal(playerAtSeat(0).referenceBallSpeedMs, 12);
  // the child grows into harder swings: the reference follows
  for (const v of [15, 15, 16, 16, 17, 17, 18, 18, 18]) noteSwing(0, "pony", v);
  assert.ok(playerAtSeat(0).referenceBallSpeedMs >= 16, "the reference follows the latest full swings");

  // somebody stronger played under the name, then the child comes back: six soft swings in a row relearn
  for (const v of [60, 61, 62, 60, 61, 62, 60, 61, 62, 60, 61, 62]) noteSwing(0, "pony", v);
  assert.ok(playerAtSeat(0).referenceBallSpeedMs >= 60);
  for (let i = 0; i < 5; i++) noteSwing(0, "pony", 13);
  assert.ok(playerAtSeat(0).referenceBallSpeedMs >= 60, "five soft swings change nothing");
  noteSwing(0, "pony", 13);
  assert.equal(playerAtSeat(0).referenceBallSpeedMs, 13, "the sixth in a row is believed");

  resetCalibration(0);
  assert.equal(playerAtSeat(0).referenceBallSpeedMs, null);
  assert.ok(playerAtSeat(0).coins > 0, "coins stay when the swing is measured again");
}

// 3. The target is the hardest hitter at the screen
{
  setRoundPlayer(1, { name: "Pappa" });
  for (const v of [12, 12, 12]) noteSwing(0, "blocks", v);
  for (const v of [60, 62, 64]) noteSwing(1, "blocks", v);
  assert.equal(targetSpeedMs(1), DEFAULT_TARGET_MS, "alone, the child's swing is played as the default target");
  assert.equal(targetSpeedMs(2), 62, "with Pappa playing, as Pappa's");
  assert.deepEqual(personalScaleFor(0, 2), { referenceMs: 12, targetMs: 62 });
  setRoundPlayer(2, { name: "Farbror" });
  for (const v of [88, 90, 92]) noteSwing(2, "blocks", v);
  assert.equal(targetSpeedMs(3), MAX_TARGET_MS, "a very big hitter does not drag the target past its cap");
  assert.equal(targetSpeedMs(2), 62, "only the seats that are playing count");
}

// 4. The Barn profile plays a calibrated swing by the player's own yardstick; Vuxen leaves it alone
{
  const shot = { speed: 0.17, direction: 0.1, loft: 0.3, source: "hardware", at: 1, side: "right", ballSpeedMs: 12, launchAngle: 0.3, totalDistance: 15 };
  const general = applyPlayerProfileToShot(shot, "kids");
  const own = applyPlayerProfileToShot(shot, "kids", { referenceMs: 12, targetMs: 62 });
  near(own.ballSpeedMs, 62, 1e-9, "the child's swing leaves as fast as Pappa's");
  assert.ok(own.ballSpeedMs > general.ballSpeedMs, "more than the profile's general lift");
  assert.ok(own.totalDistance > general.totalDistance && own.totalDistance > 150, "the measured distance follows (" + own.totalDistance + ")");
  assert.ok(own.speed > general.speed);
  assert.equal(own.direction, general.direction, "direction help is the profile's, unchanged");
  const tap = applyPlayerProfileToShot({ ...shot, ballSpeedMs: 2.5 }, "kids", { referenceMs: 12, targetMs: 62 });
  assert.equal(tap.ballSpeedMs, applyPlayerProfileToShot({ ...shot, ballSpeedMs: 2.5 }, "kids").ballSpeedMs, "a tap gets the profile's lift and no more");
  assert.deepEqual(applyPlayerProfileToShot(shot, "adult", { referenceMs: 12, targetMs: 62 }), shot, "Vuxen: exactly as measured");
  const pappa = applyPlayerProfileToShot({ ...shot, ballSpeedMs: 62 }, "kids", { referenceMs: 62, targetMs: 62 });
  assert.equal(pappa.ballSpeedMs, applyPlayerProfileToShot({ ...shot, ballSpeedMs: 62 }, "kids").ballSpeedMs, "the hardest hitter gets nothing extra");
}

// 5. Coins, stickers, ranks
{
  setRoundPlayer(3, { name: "" });
  const p0 = playerAtSeat(3);
  assert.equal(p0.id, "seat-4", "a seat without a name is its own player");
  assert.equal(p0.coins, 0);
  let out = noteSwing(3, "train", undefined);
  assert.deepEqual(out.stickers.map((s) => s.id), ["first-swing"]);
  assert.equal(out.coins, COINS_PER_SWING + COINS_PER_STICKER);
  assert.equal(out.levelUp, null);
  let hit = noteHit(3, true);
  assert.equal(hit.coins, COINS_PER_HIT);
  assert.equal(hit.streak, 1);
  noteHit(3, true);
  hit = noteHit(3, true);
  assert.ok(hit.stickers.some((s) => s.id === "streak-3"), "three hits in a row");
  assert.equal(noteHit(3, false).streak, 0, "a miss ends the streak");
  assert.equal(playerAtSeat(3).bestStreak, 3);
  noteSwing(3, "blocks", undefined);
  out = noteSwing(3, "football", undefined);
  assert.ok(out.stickers.some((s) => s.id === "explorer-3"), "three different games");
  const before = playerAtSeat(3).coins;
  const award = awardCoins(3, 30.4);
  assert.equal(award.coins, 30);
  assert.ok(award.levelUp && award.levelUp.level >= 2, "coins bring a new rank");
  assert.equal(awardCoins(3, -50).coins, 0, "coins are never taken away");
  assert.equal(playerAtSeat(3).coins, before + 30);
  assert.equal(levelFor(0).level, 1);
  assert.equal(levelFor(25).level, 2);
  assert.equal(levelFor(1e6).level, LEVELS.length);
  assert.equal(nextLevel(20).coinsLeft, 5);
  assert.equal(nextLevel(1e6), null);
  assert.equal(new Set(STICKERS.map((s) => s.id)).size, STICKERS.length, "sticker ids are unique");
  // a rocket: a swing clearly harder than the player's own
  for (const v of [20, 20, 20]) noteSwing(3, "train", v);
  out = noteSwing(3, "train", 27);
  assert.ok(out.stickers.some((s) => s.id === "rocket"));
}

// 6. Saved: a fresh start reads the same players back
{
  const saved = JSON.parse(disk.get("swingworld.players"));
  assert.equal(saved.version, 1);
  const again = await import("../src/core/players.ts?restart");
  const alva = again.listPlayers().find((p) => p.id === "name:alva");
  assert.ok(alva, "Alva is still there");
  assert.equal(alva.coins, playerAtSeat(0).coins);
  assert.equal(alva.referenceBallSpeedMs, playerAtSeat(0).referenceBallSpeedMs);
  assert.deepEqual(alva.stickers, playerAtSeat(0).stickers);
  // broken storage starts empty instead of crashing
  disk.set("swingworld.players", "{not json");
  const broken = await import("../src/core/players.ts?broken");
  assert.equal(broken.listPlayers().length, 0);
}

console.log("playersTest PASS (personal ball speed, calibration from three swings, relearning, target, Barn/Vuxen, coins, stickers, ranks, persistence)", {
  players: listPlayers().length,
});
