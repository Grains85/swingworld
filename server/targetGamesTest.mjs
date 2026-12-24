// The rules of Bullseye and Three in a row.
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

// Three in a row: which panel
{
  const frame = { halfW: 3.75, bottom: 0.3, top: 3.9 };
  assert.equal(G.panelAt(-3, 3.5, frame), 0, "top left");
  assert.equal(G.panelAt(0, 3.5, frame), 1);
  assert.equal(G.panelAt(3, 3.5, frame), 2, "top right");
  assert.equal(G.panelAt(0, 2.1, frame), 4, "the middle");
  assert.equal(G.panelAt(-3, 0.5, frame), 6, "bottom left");
  assert.equal(G.panelAt(3.75, 0.3, frame), 8, "the very corner is in");
  assert.equal(G.panelAt(3.8, 2, frame), -1, "wide");
  assert.equal(G.panelAt(0, 4, frame), -1, "over");
  assert.equal(G.panelAt(0, 0.2, frame), -1, "under");

  // noughts and crosses
  const board = Array(9).fill(null);
  assert.equal(G.markOfSeat(0, 2), "X");
  assert.equal(G.markOfSeat(1, 2), "O");
  assert.equal(G.markOfSeat(3, 4), "O");
  assert.equal(G.markOfSeat(1, 1), "X", "alone every ball is an X");
  assert.deepEqual(G.playPanel(board, -3, 3.5, frame, "X"), { kind: "mark", panel: 0, win: null, full: false });
  assert.deepEqual(G.playPanel(board, -3, 3.5, frame, "O"), { kind: "taken", panel: 0 }, "a taken panel stays whose it is");
  assert.deepEqual(G.playPanel(board, 9, 3.5, frame, "O"), { kind: "miss" });
  G.playPanel(board, 0, 2.1, frame, "O");
  G.playPanel(board, 0, 3.5, frame, "X");
  G.playPanel(board, 0, 0.5, frame, "O");
  const win = G.playPanel(board, 3, 3.5, frame, "X");
  assert.equal(win.kind, "mark");
  assert.deepEqual(win.win, { line: [0, 1, 2], mark: "X" }, "the top row");
  assert.deepEqual(G.winningLine(["X", "O", "X", "X", "O", "O", "O", "X", "X"]), null, "a full board with no line is a draw");
  assert.equal(G.boardFull(["X", "O", "X", "X", "O", "O", "O", "X", "X"]), true);
  assert.deepEqual(G.winningLine([null, null, "O", null, "O", null, "O", null, null]).line, [2, 4, 6], "a diagonal");
}

console.log("targetGamesTest PASS (bullseye rings, a round, three in a row)");
