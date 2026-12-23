import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { getLocale, setLocale, toggleLocale, onLocaleChange, L, t, TRANSLATIONS } = await import(
  "../src/i18n/index.ts"
);
const { GROUP_EN, GAME_EN } = await import("../src/i18n/catalog.ts");
const { WORLD_CATALOG } = await import("../src/catalog/world.ts");
const { createPresentState, presentGroup } = await import("../src/catalog/present.ts");

// 1. Default locale is Swedish ("sv")
assert.equal(getLocale(), "sv", "Default locale must be sv");
assert.equal(t("start.btn"), "Starta");
assert.equal(t("menu.backUpper"), "TILLBAKA");
assert.equal(t("menu.gamesCount", { count: 7 }), "7 SPEL");
assert.equal(L("Svenska", "English"), "Svenska");

// 2. Subscription & switching sv -> en -> sv
const events = [];
const unsub = onLocaleChange((loc) => events.push(loc));

setLocale("en");
assert.equal(getLocale(), "en");
assert.deepEqual(events, ["en"]);
assert.equal(t("start.btn"), "Start");
assert.equal(t("menu.backUpper"), "BACK");
assert.equal(t("menu.fullscreenUpper"), "FULLSCREEN");
assert.equal(t("menu.readyUpper"), "READY");
assert.equal(t("menu.gamesCount", { count: 7 }), "7 GAMES");
assert.equal(L("Svenska", "English"), "English");

// Setting same locale should not fire duplicate notifications
setLocale("en");
assert.deepEqual(events, ["en"]);

// 3. Verify all catalog groups and games have English translations and presentGroup localizes them
const present = createPresentState(WORLD_CATALOG);

const rootEn = presentGroup(present, "world");
assert.equal(rootEn.name, "Swingworld");
assert.ok(rootEn.tagline.includes("Choose your adventure"), "Root tagline should be English");
const rootChoicesEn = new Map(rootEn.choices.map((c) => [c.id, c]));
assert.equal(rootChoicesEn.get("pony-world")?.name, "Horse & Pony");
assert.equal(rootChoicesEn.get("sports")?.name, "Sports");
assert.equal(rootChoicesEn.get("blocks")?.name, "Block Chaos");
assert.equal(rootChoicesEn.get("robot-zombie")?.name, "Robots & Zombies");
assert.equal(new Map(presentGroup(present, "sports").choices.map((c) => [c.id, c])).get("dart")?.name, "Dart");

const ponyEn = presentGroup(present, "pony-world");
assert.equal(ponyEn.name, "Horse & Pony");
const ponyChoicesEn = new Map(ponyEn.choices.map((c) => [c.id, c]));
assert.equal(ponyChoicesEn.get("pony")?.name, "Pony Paddock");
assert.equal(ponyChoicesEn.get("runt-hagen")?.name, "Around the Farm");
assert.equal(ponyChoicesEn.get("knattecupen")?.name, "Junior Cup");
assert.equal(ponyChoicesEn.get("hopptavling")?.name, "Show Jumping");
assert.equal(ponyChoicesEn.get("galopplopp")?.name, "Gallop Race");
assert.equal(ponyChoicesEn.get("guldapplejakt")?.name, "Golden Apple Hunt");
assert.equal(ponyChoicesEn.get("ponnyspa")?.name, "Pony Spa");

// Every group and every game in WORLD_CATALOG has a non-empty English entry
for (const groupId of Object.keys(WORLD_CATALOG.groups)) {
  const en = GROUP_EN[groupId];
  assert.ok(en && en.name.trim().length > 0, "Missing English group name for " + groupId);
  assert.ok(en.tagline && en.tagline.trim().length > 0, "Missing English group tagline for " + groupId);
}
for (const gameId of Object.keys(WORLD_CATALOG.games)) {
  const en = GAME_EN[gameId];
  assert.ok(en && en.name.trim().length > 0, "Missing English game name for " + gameId);
  assert.ok(en.tagline && en.tagline.trim().length > 0, "Missing English game tagline for " + gameId);
}

// Every translation dictionary key has non-empty sv and en
for (const [key, pair] of Object.entries(TRANSLATIONS)) {
  assert.ok(pair.sv.trim().length > 0, "Empty sv translation for " + key);
  assert.ok(pair.en.trim().length > 0, "Empty en translation for " + key);
}

// 4. Toggle back to sv and unsubscribe
const toggled = toggleLocale();
assert.equal(toggled, "sv");
assert.equal(getLocale(), "sv");
assert.deepEqual(events, ["en", "sv"]);

const rootSv = presentGroup(present, "world");
const rootChoicesSv = new Map(rootSv.choices.map((c) => [c.id, c]));
assert.equal(rootChoicesSv.get("pony-world")?.name, "Häst & Ponny");
assert.equal(rootChoicesSv.get("sports")?.name, "Sport");
assert.equal(rootChoicesSv.get("blocks")?.name, "Blockkaos");

unsub();
setLocale("en");
assert.deepEqual(events, ["en", "sv"], "Unsubscribed listener must not fire");
setLocale("sv");

console.log("i18nTest OK:", Object.keys(TRANSLATIONS).length, "UI keys,", Object.keys(GAME_EN).length, "games,", Object.keys(GROUP_EN).length, "groups");
