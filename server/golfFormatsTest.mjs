// Skins and hole play: who takes a hole, what carries over, who leads and who wins.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const F = await import("../src/modes/fantasy/course/golfFormats.ts");
const names = ["Pappa", "Ella", "Noah"];

// alone, a round is stroke play whatever was picked
assert.equal(F.newFormatState("skins", 1).format, "stroke");
assert.deepEqual(F.scoreHole(F.newFormatState("stroke", 3), [4, 5, 6]), { winner: null, worth: 0, carried: 0 });
assert.deepEqual(F.holeLine(F.newFormatState("stroke", 3), { winner: null, worth: 0, carried: 0 }, names), { sv: "", en: "" });

// skins: the fewest strokes alone takes the skin; a tie carries it over
{
  const s = F.newFormatState("skins", 3);
  let r = F.scoreHole(s, [4, 5, 6]);
  assert.deepEqual(r, { winner: 0, worth: 1, carried: 0 });
  assert.equal(F.holeLine(s, r, names).sv, "Pappa tar 1 skin! Pappa leder med 1 skins.");
  r = F.scoreHole(s, [4, 4, 6]);
  assert.deepEqual(r, { winner: null, worth: 0, carried: 1 }, "two share the fewest: nobody takes it");
  assert.equal(F.holeLine(s, r, names).sv, "Delat hål! 2 skins på nästa hål");
  r = F.scoreHole(s, [5, 5, 5]);
  assert.equal(r.carried, 2);
  r = F.scoreHole(s, [6, 3, 4]);
  assert.deepEqual(r, { winner: 1, worth: 3, carried: 0 }, "the next hole won alone takes everything carried");
  assert.deepEqual(s.won, [1, 3, 0]);
  assert.equal(F.holeLine(s, r, names).en, "Ella takes 3 skins! Ella leads with 3 skins.");
  assert.deepEqual(F.leaders(s), { seats: [1], margin: 2 });
  const end = F.roundLine(s, names);
  assert.deepEqual(end.winners, [1]);
  assert.equal(end.sv, "Ella vinner med 3 skins!");
  assert.equal(s.holes, 4);
  // a player who picked up (no strokes recorded) cannot take the hole
  r = F.scoreHole(s, [0, 5, 4]);
  assert.equal(r.winner, 2);
}

// hole play: one for a hole won, nothing carried
{
  const m = F.newFormatState("match", 2);
  let r = F.scoreHole(m, [4, 4]);
  assert.deepEqual(r, { winner: null, worth: 0, carried: 0 });
  assert.equal(F.holeLine(m, r, names).sv, "Delat hål!");
  r = F.scoreHole(m, [5, 3]);
  assert.deepEqual(r, { winner: 1, worth: 1, carried: 0 });
  assert.equal(F.holeLine(m, r, names).sv, "Ella vinner hålet! Ella leder med 1.");
  r = F.scoreHole(m, [3, 6]);
  assert.equal(F.holeLine(m, r, names).sv, "Pappa vinner hålet! Det står lika.");
  const tie = F.roundLine(m, names);
  assert.deepEqual(tie.winners, [0, 1]);
  assert.equal(tie.sv, "Oavgjort mellan Pappa & Ella!");
  F.scoreHole(m, [3, 6]);
  assert.equal(F.roundLine(m, names).en, "Pappa wins with 2 holes!");
}


{
  const { handicapStrokes, netStrokes, createFantasySession, getFantasyPodium } =
    await import("../src/modes/fantasy/fantasyMultiplayer.ts");
  for (const hcp of [0, .4, .5, 9.4, 17, 18, 19.5, 36, 54]) {
    const allowances = Array.from({length:18}, (_, i) => handicapStrokes(hcp, i+1));
    assert.equal(allowances.reduce((a,b)=>a+b), Math.round(hcp));
  }
  assert.equal(handicapStrokes(20,2),2);
  assert.equal(handicapStrokes(20,3),1);
  const session=createFantasySession(2,18);
  const [a,b]=session.players;
  a.strokesByHole[9]=4;
  b.strokesByHole[9]=5;
  b.hcp=36;
  b.received=Array(18).fill(2);
  assert.equal(netStrokes(b),3);
  assert.equal(getFantasyPodium(session)[0].player,b);
  a.strokesByHole[9]=3;
  assert.deepEqual(getFantasyPodium(session).map(e=>e.rank),[1,1]);
  assert.equal(F.scoreHole(F.newFormatState("match",2),[1,2],[1,0]).winner,0);
  for(const format of ["skins","match"]){
    assert.equal(F.scoreHole(F.newFormatState(format,2),[1,2],[0,3]).winner,1);
    assert.equal(F.scoreHole(F.newFormatState(format,2),[0,2],[3,0]).winner,1);
    assert.equal(F.scoreHole(F.newFormatState(format,2),[3,4],[0,1]).winner,null);
  }
}

// A solo stretch cannot collect uncontested wins, skins, or a match bonus.
for (const format of ["match", "skins"]) {
  const state = F.newFormatState(format, 2);
  const parked = new Map();
  F.scoreHole(state, [5, 3]);
  F.scoreHole(state, [4, 4]);
  F.resizeFormatState(state, format, 1, parked);
  assert.equal(F.scoreHole(state, [3]).winner, null);
  assert.deepEqual(state.won, [0]);
  assert.deepEqual(F.roundLine(state, names).winners, []);
  F.resizeFormatState(state, format, 3, parked);
  assert.deepEqual(state.won, [0, 1, 0]);
  assert.equal(F.scoreHole(state, [5, 4, 3]).worth, format === "skins" ? 2 : 1);
}

// Manual and automatic rotation use live lies, even when replaying a scored hole.
{
  const { createFantasySession, advanceToNextPlayer } = await import("../src/modes/fantasy/fantasyMultiplayer.ts");
  for (let count = 1; count <= 4; count++) {
    const session = createFantasySession(count, 18);
    for (let mask = 0; mask < 1 << count; mask++) {
      const lies = session.players.map(p => ({ holed: !!(mask & (1 << p.id)) }));
      for (let start = 0; start < count; start++) {
        session.activePlayerIndex = start;
        const order = [...session.players.slice(start + 1), ...session.players.slice(0, start + 1)];
        const next = order.find(p => !lies[p.id].holed) ?? session.players[start];
        assert.equal(advanceToNextPlayer(session, lies), next);
        assert.equal(session.activePlayerIndex, next.id);
      }
    }
  }
}

// A player can leave, miss a hole, and rejoin alongside a new player.
// Only completed holes award neutral credit. Replaying a missed hole
// replaces that credit, including on a restored session.
{
  const { createFantasySession, recordGolfHoleScore, selectFantasyHole, setFantasyPlayerCount,
    stablefordPoints, getFantasyPodium, getPlayerTotalStrokes } =
    await import("../src/modes/fantasy/fantasyMultiplayer.ts");
  const pars = Array(18).fill(4);
  const round = createFantasySession(2, 18);
  recordGolfHoleScore(round, 4, 4);
  round.activePlayerIndex = 1;
  recordGolfHoleScore(round, 3, 4);
  setFantasyPlayerCount(round, 1);
  selectFantasyHole(round, 1);
  recordGolfHoleScore(round, 4, 4);
  selectFantasyHole(round, 2);
  round.shotsOnCurrentHole = 1;
  const restored = JSON.parse(JSON.stringify(round));
  setFantasyPlayerCount(restored, 3);
  const [host, returning, newcomer] = restored.players;
  assert.equal(restored.shotsOnCurrentHole, 1);
  assert.deepEqual(returning.missedHoles, [1]);
  assert.deepEqual(newcomer.missedHoles, [0, 1]);
  assert.equal(getPlayerTotalStrokes(returning), 3);
  assert.equal(getPlayerTotalStrokes(newcomer), 0);
  assert.deepEqual(restored.players.map(p => stablefordPoints(p, pars)), [4, 5, 4]);
  assert.deepEqual(getFantasyPodium(restored, pars).map(e => e.rank), [1, 2, 2]);
  assert.equal(getFantasyPodium(restored, pars)[0].player, returning);
  selectFantasyHole(restored, 1);
  restored.activePlayerIndex = 1;
  recordGolfHoleScore(restored, 6, 4);
  assert.deepEqual(returning.missedHoles, []);
  assert.equal(stablefordPoints(returning, pars), 3);
  assert.equal(getFantasyPodium(restored, pars)[0].player, host);
  restored.holesWon = [0, 1, 0];
  assert.equal(getFantasyPodium(restored, pars)[0].player, returning, "Match wins still decide match play");
}

console.log("golfFormatsTest PASS (skins with carry-over, hole play, handicap, late joins, returning seats and podium)");
