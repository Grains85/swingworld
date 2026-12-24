// The football cup: a shootout is over when it is decided and not before, a win takes the player on,
// a defeat or the final won starts a new cup; and the board of finds that stands in the games.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+(\?.*)?$/.test(id) ? id + ".ts" : id, context);
  },
});

const disk = new Map();
globalThis.window = {
  location: { search: "" },
  localStorage: { getItem: (k) => (disk.has(k) ? disk.get(k) : null), setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) },
};

const { FootballCup, CUP_ROUNDS, CUP_TEAMS, CUP_KICKS, CUP_EASY } = await import("../src/modes/arena/footballCup.ts");

// 1. Every match of many cups, played with every kind of luck: over exactly when it is decided
{
  let matches = 0;
  let champions = 0;
  let suddenDeaths = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const cup = new FootballCup(seed);
    let s = seed * 7919;
    const scores = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296) < 0.35 + (seed % 5) * 0.14;
    for (let kick = 0; kick < 60; kick++) {
      const round = cup.ended === "match-won" ? cup.round + 1 : cup.ended ? 0 : cup.round;
      const fresh = cup.ended !== null;
      const event = cup.kick(scores());
      assert.equal(cup.round, round, "a match won moves on a round; a cup lost or won starts again at the first");
      if (fresh) assert.equal(cup.yours.length, 1, "a new match starts from nothing");
      const mine = cup.yours.length;
      const theirs = cup.theirs.length;
      assert.ok(mine - theirs === 0 || mine - theirs === 1, "the other team answers each penalty, unless it is already settled");
      assert.equal(event.you, cup.you);
      assert.equal(event.them, cup.them);
      if (mine > CUP_KICKS) suddenDeaths += 1;
      if (event.kind === "kick") {
        assert.equal(cup.ended, null);
        assert.equal(mine, theirs, "while it goes on, both have taken as many");
        // not decided: neither is out of reach in the five, and past the five they are level
        if (mine < CUP_KICKS) assert.ok(Math.abs(cup.you - cup.them) <= CUP_KICKS - mine, "still within reach");
        else assert.equal(cup.you, cup.them, "level after five each, and after every pair after that");
        continue;
      }
      matches += 1;
      assert.notEqual(cup.you, cup.them, "a match ends with a winner");
      assert.equal(event.kind !== "match-lost", cup.you > cup.them);
      if (mine <= CUP_KICKS) {
        // decided inside the five: the loser could not have caught up with the penalties they had left
        const lead = Math.abs(cup.you - cup.them);
        const left = cup.you > cup.them ? CUP_KICKS - theirs : CUP_KICKS - mine;
        assert.ok(lead > left || (mine === CUP_KICKS && theirs === CUP_KICKS), "not over while the other side could still draw level");
      } else {
        assert.equal(mine, theirs, "one each to the end");
        assert.equal(Math.abs(cup.you - cup.them), 1, "the first pair that separates them ends it");
      }
      if (event.kind === "champion") {
        champions += 1;
        assert.equal(cup.round, CUP_ROUNDS.length - 1, "champions are made in the final");
      }
      if (event.kind === "match-won") assert.ok(cup.round < CUP_ROUNDS.length - 1);
    }
  }
  assert.ok(matches > 2000, "matches played: " + matches);
  assert.ok(champions > 20, "cups won: " + champions);
  assert.ok(suddenDeaths > 20, "some went past five each: " + suddenDeaths);
}

// 2. A cup from first penalty to last, with nothing left to luck on the player's side
{
  const cup = new FootballCup(42);
  const teams = [];
  let event = { kind: "kick" };
  for (let round = 0; round < CUP_ROUNDS.length; round++) {
    do event = cup.kick(true); while (event.kind === "kick" && cup.yours.length < 40);
    teams.push(cup.opponent.sv);
    // five scored: the worst the other team can do is draw level and go on, and the player keeps scoring
    assert.ok(event.kind === "match-won" || event.kind === "champion", "a player who never misses is never beaten");
    assert.equal(event.kind === "champion", round === CUP_ROUNDS.length - 1);
  }
  assert.equal(new Set(teams).size, CUP_ROUNDS.length, "three different teams in a cup: " + teams.join(", "));
  for (const t of teams) assert.ok(CUP_TEAMS.some((x) => x.sv === t));
  assert.equal(cup.titles, 1);
  assert.match(cup.line(true), /CUPMÄSTARE/);
  assert.match(cup.line(false), /CHAMPIONS/);
  cup.kick(false);
  assert.equal(cup.round, 0, "the next penalty starts a new cup");
  assert.equal(cup.titles, 1, "titles are kept");
  assert.match(cup.line(true), /^Kvartsfinal mot .+ · straff 2 av 5$/);
  // a player who never scores is out in the first match, and is told how it went
  const sad = new FootballCup(7);
  do event = sad.kick(false); while (event.kind === "kick" && sad.yours.length < 60);
  assert.equal(event.kind, "match-lost");
  assert.equal(sad.round, 0);
  assert.match(sad.line(true), /vann \d+–0\. Bra kämpat!/);
}

// 3. The Barn profile: the other team scores less often
{
  const goals = (easy) => {
    let n = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const cup = new FootballCup(seed);
      for (let k = 0; k < 5; k++) if (cup.kick(false, easy).theirGoal) n += 1;
    }
    return n;
  };
  const hard = goals(false);
  const easy = goals(true);
  assert.ok(easy < hard * (CUP_EASY + 0.15), `kinder in the Barn profile (${easy} against ${hard})`);
  assert.ok(easy > 0);
}

// 4. The board of finds: a board for every world, none for a game outside them, and it can be built where there is no canvas
{
  const { buildFindBoard, buildFindBoardForGame } = await import("../src/modes/shared/findBoard.ts");
  const { COLLECTION_WORLDS } = await import("../src/core/collection.ts");
  for (const world of COLLECTION_WORLDS) {
    const board = buildFindBoard(world.id);
    assert.ok(board && board.group.children.length === 3, world.id + ": a board on two posts");
    board.dispose();
  }
  assert.equal(buildFindBoard("nowhere"), null);
  assert.equal(buildFindBoardForGame("driving-range"), null);
  const safari = buildFindBoardForGame("dino-safari", { seats: () => 2 });
  assert.ok(safari);
  safari.dispose();
}

console.log("footballCupTest PASS (shootouts decided when they are, a cup through, the Barn profile, the board of finds)");
