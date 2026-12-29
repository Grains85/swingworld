// Ring rule for Blockkaos Story chapter 1: only the active quest's rings show, a ring disappears
// the moment its own target is hit, and the castle rings never show before the bridge is repaired.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { region1RingVisible, freshStoryQuestProgress } = await import("../src/modes/arena/blockkaos/storyQuest.ts");
const rings = ["bell", "tntLeft", "tntRight", "crystalLeft", "crystalRight", "crown"];
const shown = (patch) => {
  const r1 = { ...freshStoryQuestProgress().region1, ...patch };
  return rings.filter((r) => region1RingVisible(r1, r)).join(",");
};
const cases = [
  ["before bell", {}, "bell"],
  ["after bell", { bellRung: true }, "tntLeft,tntRight"],
  ["one TNT (left)", { bellRung: true, tntLeft: true }, "tntRight"],
  ["one TNT (right)", { bellRung: true, tntRight: true }, "tntLeft"],
  ["both TNT (bridge repaired)", { bellRung: true, tntLeft: true, tntRight: true }, "crystalLeft,crystalRight"],
  ["one crystal", { bellRung: true, tntLeft: true, tntRight: true, crystalLeft: true }, "crystalRight"],
  ["both crystals", { bellRung: true, tntLeft: true, tntRight: true, crystalLeft: true, crystalRight: true }, "crown"],
  ["crown hit once", { bellRung: true, tntLeft: true, tntRight: true, crystalLeft: true, crystalRight: true, crownHits: 1 }, ""],
  ["king defeated", { bellRung: true, tntLeft: true, tntRight: true, crystalLeft: true, crystalRight: true, crownHits: 2, bossDefeated: true }, ""],
];
for (const [name, patch, want] of cases) {
  const got = shown(patch);
  assert.equal(got, want, name + ": expected [" + want + "] got [" + got + "]");
}
// castle rings never before the bridge, whatever the crystal flags say
for (const patch of [{}, { bellRung: true }, { bellRung: true, tntLeft: true }, { crystalLeft: false, crystalRight: false }]) {
  const r1 = { ...freshStoryQuestProgress().region1, ...patch };
  for (const r of ["crystalLeft", "crystalRight", "crown"]) assert.equal(region1RingVisible(r1, r), false, "castle ring " + r + " before bridge");
}
console.log("storyRegion1RingTest OK: " + cases.length + " progress states");
