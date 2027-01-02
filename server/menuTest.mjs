import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({resolve(id, context, next) {
  return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
}});

const { WORLD_CATALOG } = await import("../src/catalog/world.ts");
const { validateCatalog } = await import("../src/catalog/validate.ts");
const { createPresentState, presentGroup, reachableActiveGames } = await import("../src/catalog/present.ts");
const { MenuNavigator } = await import("../src/nav/MenuNavigator.ts");
const { ACTIVE_GAME_IDS } = await import("../src/catalog/games.ts");

assert.deepEqual(validateCatalog(WORLD_CATALOG), []);
assert(
  ACTIVE_GAME_IDS.length >= 16 &&
    ACTIVE_GAME_IDS.includes("bowling") &&
    ACTIVE_GAME_IDS.includes("tradgardskriget"),
  "Alla aktiva spellägen inklusive bowling och Trädgårdskriget ska finnas",
);

// Home screen has 6 cards (including Dart)
const world = presentGroup(createPresentState(WORLD_CATALOG), "world");
assert.equal(world.choices.length, 5);
assert.deepEqual(
  world.choices.map((c) => c.id),
  ["fantasy-golf", "pony-world", "sports", "blocks", "robot-zombie"],
);
assert.equal(world.left.id, "fantasy-golf");
assert.equal(world.right.id, "robot-zombie");

// Every category screen shows ALL its games on a single page (max 2 steps to any game!)
const ponyWorld = presentGroup(createPresentState(WORLD_CATALOG), "pony-world");
assert.equal(ponyWorld.choices.length, 3);
assert.deepEqual(
  ponyWorld.choices.map((c) => c.id),
  ["horse-day", "pony", "horse-walk"],
);

const sports = presentGroup(createPresentState(WORLD_CATALOG), "sports");
assert.equal(sports.choices.length, 7);
assert.deepEqual(
  sports.choices.map((c) => c.id),
  ["goal-shots", "bowling", "dart", "bullseye", "duck-pond", "bubble-shooter", "mini-golf"],
);

const robotZombie = presentGroup(createPresentState(WORLD_CATALOG), "robot-zombie");
assert.equal(robotZombie.choices.length, 9);
assert.deepEqual(
  robotZombie.choices.map((c) => c.id),
  ["boss-battle", "train", "robotfaltet", "zombietaget", "tradgardskriget", "garden-3d", "garden-adventure", "crystal-front", "desert-marksman"],
);
// no card in Robotar & Zombies is a folder: the garden games stand beside the others
assert(robotZombie.choices.every((c) => c.kind !== "group"), "Robotar & Zombies ska inte ha någon undermapp");
assert.equal(WORLD_CATALOG.groups["garden-modes"], undefined);

// MenuNavigator multi-choice navigation & back navigation
const nav = new MenuNavigator(WORLD_CATALOG);
assert.equal(nav.onUnknown().type, "ignore");
assert.equal(nav.view().groupId, "world");

// 1-step direct launches from Home
const blocksStep = nav.onChoice(3);
assert.equal(blocksStep.view.groupId, "blocks");
assert.deepEqual(blocksStep.view.choices.map((c) => c.id), ["blockkaos-story", "blockkaos-bomb", "blockkaos-range"]);
assert.equal(nav.goBack().type, "back");

// 2-step launches: Home -> Fantasi-golf -> all 15 courses plus driving range
const fantasyGroup = presentGroup(createPresentState(WORLD_CATALOG), "fantasy-golf");
assert.equal(fantasyGroup.choices.length, 16);
for (const id of ["wind-gate", "magic-golf"]) assert.equal(fantasyGroup.choices.filter(c => c.id === id).length, 1);
assert.equal(nav.onChoice(0).type, "move");
assert.equal(nav.view().groupId, "fantasy-golf");
for (let i = 0; i < fantasyGroup.choices.length; i++) {
  const pick = nav.onChoice(i);
  assert.equal(pick.type, "game");
  assert.equal(pick.game.id, fantasyGroup.choices[i].id);
}
assert.equal(nav.goBack().type, "back");
assert.equal(nav.view().groupId, "world");

// 2-step launches: Home -> Häst -> all horse games
assert.equal(nav.onChoice(1).type, "move");
assert.equal(nav.view().groupId, "pony-world");
for (let i = 0; i < ponyWorld.choices.length; i++) {
  const pick = nav.onChoice(i);
  assert.equal(pick.type, "game");
  assert.equal(pick.game.id, ponyWorld.choices[i].id);
}
assert.equal(nav.goBack().type, "back");
assert.equal(nav.view().groupId, "world");

// 2-step launches: Home -> Sport -> Målskott (Fotboll · Bandy · Ishockey), Bowling, Dart
assert.equal(nav.onChoice(2).type, "move");
assert.equal(nav.view().groupId, "sports");
assert.equal(nav.onChoice(0).game.id, "goal-shots");
assert.equal(nav.onChoice(1).game.id, "bowling");
assert.equal(nav.onChoice(2).game.id, "dart");
assert.equal(nav.onChoice(3).game.id, "bullseye");
assert.equal(nav.onChoice(4).game.id, "duck-pond");
assert.equal(nav.goBack().type, "back");
assert.equal(nav.view().groupId, "world");

// 2-step launches: Home -> Robotar & Zombies -> every one of its games, the two garden games among them
assert.equal(nav.onChoice(4).type, "move");
assert.equal(nav.view().groupId, "robot-zombie");
for (let i = 0; i < robotZombie.choices.length; i++) {
  const pick = nav.onChoice(i);
  assert.equal(pick.type, "game");
  assert.equal(pick.game.id, robotZombie.choices[i].id);
}
assert.equal(nav.goBack().type, "back");
assert.equal(nav.view().groupId, "world");

// Verify an extra sport can be registered cleanly without rewriting navigation
const extra = structuredClone(WORLD_CATALOG);
extra.games.curling = {
  id: "curling",
  name: "Curling",
  group: "sports",
  status: "active",
  preview: "/menu/arena.jpg",
  mode: "hockey",
};
extra.groups.sports.children.push("curling");
assert.deepEqual(validateCatalog(extra), []);
assert(reachableActiveGames(createPresentState(extra)).includes("curling"));

const reachable = reachableActiveGames(createPresentState(WORLD_CATALOG));
for (const id of ACTIVE_GAME_IDS) assert(reachable.includes(id), id + " ska vara nåbar");

const dup = structuredClone(WORLD_CATALOG);
dup.groups.sports.children = ["goal-shots", "goal-shots"];
assert(validateCatalog(dup).some((error) => error.includes("Dubblett")));

const missing = structuredClone(WORLD_CATALOG);
missing.groups.sports.children = ["goal-shots", "saknas"];
assert(validateCatalog(missing).some((error) => error.includes("Saknad")));

const cycle = structuredClone(WORLD_CATALOG);
cycle.groups.sports.children = ["world", "goal-shots"];
assert(validateCatalog(cycle).some((error) => error.includes("Cykel")));

// Verify menu ball flight uses real 3D golf ball physics, pinhole projection, and multi-card zone mapping
const { MENU_CAMERA, projectMenuPoint, pickChoiceIndexFromShot } = await import("../src/ui/menuBallFlight.ts");
const { BALL_RADIUS, createBallState, stepBall } = await import("../src/physics/golfBall.ts");
const { launchFromShot } = await import("../src/physics/launch.ts");

const teeProj = projectMenuPoint({ x: 0, y: MENU_CAMERA.teeY, z: 0 }, 1920, 1080);
assert(Math.abs(teeProj.nx - 0.5) < 0.001, "Tee ska projiceras i mitten horisontellt");
assert(Math.abs(teeProj.ny - 0.775) < 0.002, "Tee ska projiceras på utslagsplatsen");

function simScreenPath(shot, steps = 45) {
  const c = launchFromShot(shot);
  const s = createBallState({ x: 0, y: MENU_CAMERA.teeY, z: 0 }, c.ballSpeedMs, c.launchAngle, c.direction, c.backspinRpm, c.sidespinRpm);
  let minNy = 1;
  let bounced = false;
  for (let i = 0; i < steps; i++) {
    const r = stepBall(s, 1 / 60, BALL_RADIUS);
    if (r.bounced) bounced = true;
    const p = projectMenuPoint(s.pos, 1920, 1080);
    if (p.ny < minNy) minNy = p.ny;
  }
  return { end: projectMenuPoint(s.pos, 1920, 1080), minNy, bounced, pos: s.pos };
}

const highLeft = simScreenPath({ speed: 0.75, direction: -0.32, loft: 0.65, ballSpeedMs: 44, launchAngle: 0.42, backspinRpm: 5200, sidespinRpm: -1800 });
const lowRight = simScreenPath({ speed: 0.25, direction: 0.32, loft: 0.08, ballSpeedMs: 14, launchAngle: 0.09, backspinRpm: 1600, sidespinRpm: 600 });
assert(highLeft.end.nx < 0.42, "Vänsterslag ska flyga vänster i riktig 3D-fysik");
assert(lowRight.end.nx > 0.58, "Högerslag ska flyga höger i riktig 3D-fysik");
assert(highLeft.minNy < lowRight.minNy - 0.25, "Högt slag ska nå markant högre på skärmen än lågt slag");
assert(lowRight.bounced, "Lågt mjukt slag ska studsa på gräset");

const slice = simScreenPath({ speed: 0.8, direction: 0, loft: 0.35, ballSpeedMs: 46, launchAngle: 0.24, backspinRpm: 3200, sidespinRpm: 3200 }, 90);
const hook = simScreenPath({ speed: 0.8, direction: 0, loft: 0.35, ballSpeedMs: 46, launchAngle: 0.24, backspinRpm: 3200, sidespinRpm: -3200 }, 90);
assert(slice.pos.x * hook.pos.x < 0 && Math.abs(slice.pos.x) > 0.4 && Math.abs(hook.pos.x) > 0.4, "Sidspinn ska skruva bollen fysiskt åt motsatta håll");

// Multi-card golf ball zone mapping across 5 cards
assert.equal(pickChoiceIndexFromShot({ speed: 0.65, direction: -0.45, loft: 0.25 }, 5), 0);
assert.equal(pickChoiceIndexFromShot({ speed: 0.65, direction: 0, loft: 0.25 }, 5), 2);
assert.equal(pickChoiceIndexFromShot({ speed: 0.65, direction: 0.45, loft: 0.25 }, 5), 4);
assert.equal(pickChoiceIndexFromShot({ speed: 0.65, direction: -0.4, loft: 0.25 }, 3), 0);
assert.equal(pickChoiceIndexFromShot({ speed: 0.65, direction: 0, loft: 0.25 }, 3), 1);
assert.equal(pickChoiceIndexFromShot({ speed: 0.65, direction: 0.4, loft: 0.25 }, 3), 2);

console.log("Menykatalog (16 aktiva spel, max 2 steg), riktig 3D-bollfysik, zonträffar över N kort och validering OK");
