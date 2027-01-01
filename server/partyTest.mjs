// Players taking turns in the games outside golf (src/core/party.ts): the turn passes shot by shot,
// each shot is counted for the player who took it, and whatever the game's score rises by is theirs.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const P = await import("../src/core/party.ts");

// one player: every shot and every point is theirs
P.setPartyCount(1);
P.resetParty();
for (const score of ["10", "25", "25", "60"]) {
  P.partyShot();
  P.partyShotDelivered();
  P.partyScore(score);
}
let s = P.getParty();
assert.equal(s.count, 1);
assert.deepEqual([s.players[0].shots, s.players[0].points], [4, 60]);

// three players, a game that shows the result after the shot ("120 p", "45 %" — any text with a number)
P.setPartyCount(3);
P.resetParty();
const results = ["30 p", "30 p", "75 p", "100 p", "100 p", "180 p", "200 p"];
results.forEach((r, i) => {
  assert.equal(P.getParty().active, i % 3, "the turn passes round the players");
  const next = P.partyShot();
  assert.equal(next, (i + 1) % 3);
  P.partyShotDelivered();
  P.partyScore(r);
});
s = P.getParty();
assert.deepEqual(s.players.map((p) => p.shots), [3, 2, 2]);
assert.deepEqual(s.players.map((p) => p.points), [30 + 25 + 20, 0, 45 + 80], "points go to the player whose shot earned them");
assert.ok(s.scored);
assert.equal(s.players[0].name, "Spelare 1");
assert.equal(P.getParty(false).players[1].name, "Player 2");

// a game that shows its running total in the moment of the next swing (the total BEFORE that swing):
// the rise still belongs to the player who made it
P.resetParty();
const before = ["0%", "25%", "25%", "40%"]; // shown as shot 1..4 is handed over
before.forEach((r) => {
  P.partyShot();
  P.partyScore(r);
  P.partyShotDelivered();
});
s = P.getParty();
assert.deepEqual(s.players.map((p) => p.points), [25, 0, 15], "a total shown with the next shot is credited to the shot before");

// a game that starts over by itself (its score is back at 0): the tally starts over with it, and the
// shot just taken is the new game's first
P.resetParty();
for (const r of ["40", "90"]) {
  P.partyShot();
  P.partyShotDelivered();
  P.partyScore(r);
}
P.partyShot(); // player 3 hits the first ball of the new game ...
P.partyScore("0"); // ... which the game shows with its score back at nothing
P.partyShotDelivered();
P.partyScore("15");
s = P.getParty();
assert.deepEqual(s.players.map((p) => p.shots), [0, 0, 1], "a new game: only its own shots are counted");
assert.deepEqual(s.players.map((p) => p.points), [0, 0, 15], "a new game: only its own points are counted");

// fewer players: whoever was up beyond the new count hands over to the first
P.partyShot();
P.partyShotDelivered();
P.setPartyCount(2);
assert.ok(P.getParty().active < 2 && P.getParty().players.length === 2);
P.setPartyCount(9);
assert.equal(P.getParty().count, 4);
P.setPartyCount(1);
// A player can drop out while the ball is still flying. Their points
// must stay on that seat, including updates arriving with the next shot.
for (const late of [false, true]) {
  P.setPartyCount(2);
  P.resetParty();
  const credits = [];
  const unsubscribe = P.onPartyPoints((seat, delta) => credits.push([seat, delta]));
  P.partyShot();
  P.partyShotDelivered();
  P.partyScore("10");
  P.partyShot();
  P.partyShotDelivered();
  P.setPartyCount(1);
  assert.equal(P.getParty().shooter, 0, "visible shooter stays inside the roster");
  if (late) P.partyShot();
  P.partyScore("35");
  if (!late) P.partyShot();
  P.partyShotDelivered();
  P.partyScore("40");
  unsubscribe();
  assert.deepEqual(credits, [[0, 10], [1, 25], [0, 5]], "updates belong to the original shooter");
  P.setPartyCount(2);
  assert.deepEqual(P.getParty().players.map(p => [p.shots, p.points]), [[2, 15], [1, 25]]);
}
P.setPartyCount(1);
P.resetParty();
console.log("partyTest OK: turns pass shot by shot, shots and points are tallied per player (result shown after the shot or with the next one), 1-4 players");
