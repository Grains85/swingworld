// Collections: every world's games and finds, how many hits a find takes, that a hit in a game is
// counted in that game's world for the saved player, that it is still there after a restart, and
// what the games that show the finds are given (the horses, the village, the robots on the train).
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
  localStorage: {
    getItem: (k) => (disk.has(k) ? disk.get(k) : null),
    setItem: (k, v) => void disk.set(k, String(v)),
    removeItem: (k) => void disk.delete(k),
  },
};

const { COLLECTION_WORLDS, FIND_AT, worldOfGame, collectionWorld, foundCount, hitsToNext, collectionStep } = await import("../src/core/collection.ts");
const { findArt } = await import("../src/ui/collectionArt.ts");
const { GAMES } = await import("../src/catalog/games.ts");
const { noteSwing, noteHit, awardCoins, playerAtSeat, worldHits, COINS_PER_HIT } = await import("../src/core/players.ts");
const { partyFound } = await import("../src/core/collectionParty.ts");
const { setPartyCount } = await import("../src/core/party.ts");
const { herd, ponyIds, stablePonyIds } = await import("../src/modes/pony/herd.ts");
const { setRoundPlayer } = await import("../src/modes/fantasy/course/roundSetup.ts");

// 1. The catalogue: six worlds, eight finds each, every game a real one and in one world only
{
  const modes = new Set(Object.values(GAMES).map((g) => g.mode).filter(Boolean));
  // Games that are played from the working tree but are not in the committed catalogue yet (their
  // catalogue entries are somebody's work in progress): a world may name them ahead of that.
  for (const pending of ["hyper-rail", "duck-pond", "garden-3d", "football", "bandy", "hockey"]) modes.add(pending);
  const seen = new Map();
  assert.equal(COLLECTION_WORLDS.length, 6);
  assert.equal(new Set(COLLECTION_WORLDS.map((w) => w.id)).size, COLLECTION_WORLDS.length, "world ids are unique");
  for (const w of COLLECTION_WORLDS) {
    assert.equal(w.finds.length, FIND_AT.length, w.id + ": a find for every step");
    assert.equal(new Set(w.finds.map((f) => f.id)).size, w.finds.length, w.id + ": find ids are unique");
    assert.equal(new Set(w.finds.map((f) => f.sv)).size, w.finds.length, w.id + ": no two finds share a name");
    assert.equal(new Set(w.finds.map((f) => JSON.stringify(f.look))).size, w.finds.length, w.id + ": no two finds look alike");
    assert.ok(w.games.length > 0, w.id + " has games");
    for (const g of w.games) {
      assert.ok(modes.has(g), `${w.id}: "${g}" is a game in the catalogue`);
      assert.ok(!seen.has(g), `"${g}" is in one world only (${seen.get(g)} and ${w.id})`);
      seen.set(g, w.id);
      assert.equal(worldOfGame(g), w);
    }
    for (const f of w.finds) {
      assert.ok(f.sv && f.en, w.id + "/" + f.id + " has both names");
      const art = findArt(f.look);
      assert.ok(art.startsWith("<svg") || art.startsWith("<span"), w.id + "/" + f.id + " is drawn");
      assert.ok(!art.includes("undefined") && !art.includes("NaN"), w.id + "/" + f.id + ": nothing missing in its picture");
    }
    assert.equal(collectionWorld(w.id), w);
  }
  for (let i = 1; i < FIND_AT.length; i++) assert.ok(FIND_AT[i] > FIND_AT[i - 1], "each find takes more hits than the last");
  assert.equal(FIND_AT[0], 1, "the first hit finds the first one");
  assert.equal(worldOfGame("driving-range"), null, "a game outside the worlds");
  assert.equal(worldOfGame(undefined), null);
  assert.equal(collectionWorld("nowhere"), null);
}

// 2. Hits to finds
{
  const stable = collectionWorld("stable");
  assert.equal(foundCount(stable, 0), 0);
  assert.equal(hitsToNext(stable, 0), 1);
  assert.equal(foundCount(stable, 1), 1);
  assert.equal(hitsToNext(stable, 1), 2);
  assert.equal(foundCount(stable, 5), 2);
  assert.equal(hitsToNext(stable, 5), 1);
  assert.equal(foundCount(stable, 35), 7);
  assert.equal(foundCount(stable, 36), 8);
  assert.equal(hitsToNext(stable, 36), null);
  assert.equal(foundCount(stable, 1e6), 8, "never more than there are");
  const last = collectionStep(stable, 35, 36);
  assert.deepEqual(last.found.map((f) => f.id), ["tindra"]);
  assert.equal(last.complete, true);
  assert.equal(collectionStep(stable, 36, 37).complete, false, "complete is said once");
  assert.deepEqual(collectionStep(stable, 36, 37).found, []);
}

// 3. A hit is counted in the world of the game the seat last swung in
{
  setRoundPlayer(0, { name: "Alva" });
  setRoundPlayer(1, { name: "Nils" });
  noteSwing(0, "pony", undefined);
  let hit = noteHit(0, true);
  assert.equal(hit.collection.world.id, "stable");
  assert.deepEqual(hit.collection.found.map((f) => f.id), ["karamell"], "the first hit finds the first horse");
  assert.equal(hit.collection.have, 1);
  assert.equal(hit.collection.left, 2);
  assert.equal(hit.coins, COINS_PER_HIT, "a find is its own reward: the coins are the hit's");
  assert.equal(noteHit(0, false).collection, null, "a miss finds nothing");
  noteSwing(0, "galopplopp", undefined);
  hit = noteHit(0, true);
  assert.deepEqual(hit.collection.found, [], "another pony game, the same stable: one hit left");
  assert.equal(hit.collection.left, 1);
  noteSwing(0, "horse-golf", undefined);
  hit = noteHit(0, true);
  assert.deepEqual(hit.collection.found.map((f) => f.id), ["pussel"], "the horse course counts in the stable too");

  // another seat, another game: its own world, its own player
  noteSwing(1, "blocks", undefined);
  hit = noteHit(1, true);
  assert.equal(hit.collection.world.id, "village");
  assert.deepEqual(hit.collection.found.map((f) => f.id), ["koja"]);
  assert.equal(playerAtSeat(1).finds.stable, undefined);
  assert.equal(playerAtSeat(0).finds.stable, 3);
  // ... and Alva's next hit is still counted where she last swung
  assert.equal(noteHit(0, true).collection.world.id, "stable");

  // a game outside the worlds: a hit, coins, no find
  noteSwing(0, "driving-range", undefined);
  hit = noteHit(0, true);
  assert.equal(hit.collection, null);
  assert.ok(hit.coins >= COINS_PER_HIT);
  assert.equal(awardCoins(0, 5).collection, null, "coins alone find nothing");

  // the whole workshop: eight robots, the last one completes it, and nothing more after that
  noteSwing(1, "train", undefined);
  const found = [];
  let completes = 0;
  for (let i = 0; i < 40; i++) {
    const out = noteHit(1, true);
    found.push(...out.collection.found.map((f) => f.id));
    if (out.collection.complete) completes += 1;
  }
  assert.deepEqual(found, collectionWorld("workshop").finds.map((f) => f.id), "every robot, in order");
  assert.equal(completes, 1);
  assert.equal(noteHit(1, true).collection.left, null);
}

// 4. What the games show: the finds of whoever at the screen has found most
{
  // Alva (seat 0) has four hits in the stable, Nils (seat 1) the whole workshop and one building
  assert.equal(worldHits(0, "stable"), 4);
  assert.equal(worldHits(1, "stable"), 0);
  assert.equal(worldHits(3, "stable"), 0, "a seat nobody has played from");
  assert.equal(Object.keys(JSON.parse(disk.get("swingworld.players")).players).length, 2, "asking makes no player");
  setPartyCount(1);
  assert.deepEqual(partyFound("stable").map((f) => f.id), ["karamell", "pussel"]);
  assert.deepEqual(partyFound("workshop"), [], "Nils is not playing");
  assert.deepEqual(partyFound("village"), []);
  setPartyCount(2);
  assert.equal(partyFound("workshop").length, 8, "with Nils playing, his robots ride along");
  assert.deepEqual(partyFound("village").map((f) => f.id), ["koja"]);
  assert.deepEqual(partyFound("stable").map((f) => f.id), ["karamell", "pussel"]);
  setPartyCount(1);

  // the stable's horses are ponies of the herd, by the same ids, names and coats, and are not among the ten to choose from
  const stable = collectionWorld("stable");
  assert.deepEqual(stable.finds.map((f) => f.id), [...stablePonyIds]);
  assert.equal(ponyIds.length, 10);
  for (const f of stable.finds) {
    assert.ok(herd[f.id], f.id + " is a pony of the herd");
    assert.equal(herd[f.id].name, f.sv, f.id + ": one name in the book and in the paddock");
    assert.equal(herd[f.id].coat, parseInt(f.look.coat.slice(1), 16), f.id + ": one coat");
    assert.equal(herd[f.id].hair, parseInt(f.look.mane.slice(1), 16), f.id + ": one mane");
    assert.ok(!ponyIds.includes(f.id), f.id + " is found, not chosen");
  }
  assert.equal(new Set(Object.values(herd).map((p) => p.name)).size, Object.keys(herd).length, "no two ponies share a name");
}

// 5. Saved: a fresh start reads the finds back; a world that no longer exists is dropped
{
  const saved = JSON.parse(disk.get("swingworld.players"));
  assert.equal(saved.players["name:alva"].finds.stable, 4);
  saved.players["name:alva"].finds.nowhere = 9;
  saved.players["name:alva"].finds.village = "many";
  delete saved.players["name:nils"].finds; // a save from before there were collections
  disk.set("swingworld.players", JSON.stringify(saved));
  const again = await import("../src/core/players.ts?restart");
  const alva = again.listPlayers().find((p) => p.id === "name:alva");
  assert.deepEqual(alva.finds, { stable: 4, village: 0 });
  assert.deepEqual(again.listPlayers().find((p) => p.id === "name:nils").finds, {});
}

console.log("collectionTest PASS (catalogue, hits to finds, a hit in its game's world, what the games show, saved)", {
  worlds: COLLECTION_WORLDS.length,
  finds: COLLECTION_WORLDS.reduce((n, w) => n + w.finds.length, 0),
});
