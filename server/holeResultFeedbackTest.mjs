// Hole-out banner and previous-hole results: score terms (SV/EN), banner payload and the
// lifecycle of the previous-hole results card.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { golfScoreTerm, formatToPar, buildHoleOutBanner, buildPrevHoleResults, PreviousHoleResultsState } = await import(
  "../src/modes/fantasy/holeResultFeedback.ts"
);
const { createFantasySession, recordGolfHoleScore } = await import("../src/modes/fantasy/fantasyMultiplayer.ts");

// 1. Score terms
const term = (s, p) => golfScoreTerm(s, p);
assert.equal(term(1, 3).sv, "HOLE-IN-ONE!");
assert.equal(term(1, 3).en, "HOLE IN ONE!");
assert.equal(term(1, 4).en, "HOLE IN ONE!");
assert.equal(term(2, 5).sv, "ALBATROSS!");
assert.equal(term(2, 5).en, "ALBATROSS!");
assert.equal(term(3, 5).en, "EAGLE!");
assert.equal(term(2, 4).en, "EAGLE!");
assert.equal(term(3, 4).sv, "BIRDIE!");
assert.equal(term(3, 4).en, "BIRDIE!");
assert.equal(term(4, 4).sv, "PAR");
assert.equal(term(3, 3).en, "PAR");
assert.equal(term(5, 4).sv, "BOGEY");
assert.equal(term(6, 4).sv, "DUBBELBOGEY");
assert.equal(term(6, 4).en, "DOUBLE BOGEY");
assert.equal(term(7, 4).sv, "TRIPPELBOGEY");
assert.equal(term(7, 4).en, "TRIPLE BOGEY");
assert.equal(term(8, 4).sv, "+4");
assert.equal(term(8, 4).en, "+4");
assert.equal(term(9, 3).en, "+6");
assert.equal(term(3, 4).badgeEn, "BIRDIE");
assert.equal(term(1, 3).tone, "gold");
assert.equal(term(2, 5).tone, "gold");
assert.equal(term(3, 5).tone, "gold");
assert.equal(term(3, 4).tone, "birdie");
assert.equal(term(4, 4).tone, "par");
assert.equal(term(5, 4).tone, "bogey");
assert.equal(term(6, 4).tone, "over");
assert.equal(term(8, 4).tone, "over");
assert.equal(formatToPar(0), "E");
assert.equal(formatToPar(-2), "-2");
assert.equal(formatToPar(3), "+3");

// 2. Hole-out banner payload (multiplayer: the player who holed out, with colour and total)
const pars = [4, 4, 3, 5];
const session = createFantasySession(3, 4, ["Alva", "Leo", "Johan"]);
session.players[0].strokesByHole[0] = 5; // +1
session.activePlayerIndex = 1;
recordGolfHoleScore(session, 3, 4, 0); // Leo birdie on hole 1
const banner = buildHoleOutBanner(session, pars, 3, 4, 1, "holed");
assert.equal(banner.playerName, "Leo");
assert.equal(banner.color, session.players[1].color);
assert.equal(banner.strokes, 3);
assert.equal(banner.par, 4);
assert.equal(banner.term.en, "BIRDIE!");
assert.equal(banner.toPar, -1);
assert.equal(banner.multiplayer, true);
assert.equal(banner.kind, "holed");
const gimme = buildHoleOutBanner(session, pars, 4, 4, 1, "gimme");
assert.equal(gimme.kind, "gimme");
const auto = buildHoleOutBanner(session, pars, 5, 4, 1, "autoputt", 2);
assert.equal(auto.kind, "autoputt");
assert.equal(auto.autoPutt, 2);
assert.equal(auto.term.sv, "BOGEY");
const solo = createFantasySession(1, 4, ["Johan"]);
assert.equal(buildHoleOutBanner(solo, pars, 1, 4, 1, "holed").multiplayer, false);

// 3. Previous-hole results lifecycle
const state = new PreviousHoleResultsState();
// Hole 1 at the start of a round: nothing to show
assert.equal(state.holeLoaded(0, false), null);
session.players[0].strokesByHole[0] = 5;
session.players[1].strokesByHole[0] = 3;
session.players[2].strokesByHole[0] = 4;
const results = buildPrevHoleResults(session, pars, 0, 1, 4, [5, 3, 4]);
assert.equal(results.rows.length, 3);
assert.deepEqual(results.rows.map((r) => r.name), ["Alva", "Leo", "Johan"]);
assert.deepEqual(results.rows.map((r) => r.strokes), [5, 3, 4]);
assert.deepEqual(results.rows.map((r) => r.term.badgeSv), ["BOGEY", "BIRDIE", "PAR"]);
assert.deepEqual(results.rows.map((r) => formatToPar(r.toPar)), ["+1", "-1", "E"]);
assert.deepEqual(results.rows.map((r) => r.color), session.players.map((p) => p.color));

state.remember(results);
// advancing to hole 2 shows it
const shown = state.holeLoaded(1, true);
assert.ok(shown, "results shown on hole 2");
assert.equal(shown.holeNumber, 1);
assert.equal(shown.par, 4);
assert.equal(state.visible(), shown);
// stays until the first shot
assert.equal(state.visible()?.rows.length, 3);
state.firstShot();
assert.equal(state.visible(), null);

// manual dismiss
state.remember(results);
assert.ok(state.holeLoaded(1, true));
state.dismiss();
assert.equal(state.visible(), null);

// jump / replay / restart: a non-natural load never shows it, and drops the pending results
state.remember(results);
assert.equal(state.holeLoaded(1, false), null);
state.remember(results);
assert.equal(state.holeLoaded(0, false), null, "replay of hole 1");
state.remember(results);
assert.equal(state.holeLoaded(5, true), null, "jump to a hole that is not the next one");
// new round / menu exit
state.remember(results);
state.holeLoaded(1, true);
state.reset();
assert.equal(state.visible(), null);
assert.equal(state.holeLoaded(2, true), null);
// nothing remembered: hole 2 loaded naturally shows nothing
assert.equal(state.holeLoaded(1, true), null);

// hole 17 -> 18
const r17 = buildPrevHoleResults(session, pars, 16, 17, 4, [4, 4, 4]);
state.remember(r17);
assert.equal(state.holeLoaded(17, true)?.holeNumber, 17);

console.log("holeResultFeedbackTest: ok");
