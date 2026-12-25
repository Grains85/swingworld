// Block Chaos missions: the rules (stars, life bar, the least a hit does, the star book), the
// world's part (where a landmark stands, where to aim, how it crumbles and comes down) and the
// game played through as a child and as a grown-up.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const M = await import("../src/modes/arena/blocks/missions.ts");
const { ICON_ROWS, buildingIcon, starIcon } = await import("../src/modes/arena/blocks/missionIcons.ts");
const { BlocksMode } = await import("../src/modes/arena/BlocksMode.ts");
const { Block, WORLD_THEMES } = await import("../src/modes/arena/blocks/worlds.ts");
const { setPlayerProfile, applyPlayerProfileToShot } = await import("../src/core/playerProfile.ts");

// ---- 1. The rules ----------------------------------------------------------------------------

// from within reach: three balls for three stars for a child (two hits and a miss), two for a grown-up
assert.deepEqual(M.starPlan(20, true), { three: 3, two: 5 });
assert.deepEqual(M.starPlan(20, false), { three: 2, two: 4 });
// balls needed to get there are not counted against the player
assert.deepEqual(M.starPlan(48, true), { three: 4, two: 6 }, "48 m is two swings for a child");
assert.deepEqual(M.starPlan(48, false), { three: 2, two: 4 }, "48 m is one swing for a grown-up");
assert.deepEqual(M.starPlan(200, false), { three: 4, two: 6 });

const plan = { three: 3, two: 5 };
assert.deepEqual([1, 2, 3, 4, 5, 6, 40].map((n) => M.starsFor(n, plan)), [3, 3, 3, 2, 2, 1, 1], "the last star is never lost");
// the card before any ball, and after each one played out without the building coming down
assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map((n) => M.starsInReach(n, plan)), [3, 3, 3, 2, 2, 1, 1]);
assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map((n) => M.ballsBeforeStarFalls(n, plan)), [3, 2, 1, 2, 1, 0, 0]);

assert.equal(M.lifeFraction(100, 100), 1);
assert.equal(M.lifeFraction(100, 48), 0, "the bar is empty where the building falls");
assert.equal(M.lifeFraction(100, 10), 0);
assert(Math.abs(M.lifeFraction(100, 74) - 0.5) < 1e-9);
assert.equal(M.blocksToFall(100, 100), 52);
for (const blocks of [32, 63, 80, 108, 152, 166, 179, 506]) {
  assert(2 * M.guaranteedDamage(blocks, true) >= M.blocksToFall(blocks, blocks), "two hits bring any building down for a child (" + blocks + ")");
  assert(3 * M.guaranteedDamage(blocks, false) >= M.blocksToFall(blocks, blocks), "three for a grown-up (" + blocks + ")");
  assert(2 * M.guaranteedDamage(blocks, false) < M.blocksToFall(blocks, blocks) + 2, "and two of a grown-up's least hits do not");
}
assert(M.standOff(true).out < M.standOff(false).out, "a child stands nearer");
assert(M.missionDistanceWeight("bridge") > M.missionDistanceWeight("tower"));

// the star book: the best per building, kept between sittings, and a broken book is an empty one
{
  const kept = new Map();
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
  const book = new M.StarBook(storage);
  assert.equal(book.best("gron-borg", "0,-1"), 0);
  assert.equal(book.record("gron-borg", "0,-1", 2), true);
  assert.equal(book.record("gron-borg", "0,-1", 1), false, "fewer stars than it has are not written down");
  assert.equal(book.record("gron-borg", "0,-1", 3), true);
  assert.equal(book.record("gron-borg", "0,-2", 1), true);
  assert.equal(book.record("isrike", "0,-1", 2), true);
  assert.equal(book.total("gron-borg"), 4);
  assert.equal(book.buildings("gron-borg"), 2);
  const again = new M.StarBook(storage);
  assert.equal(again.best("gron-borg", "0,-1"), 3, "the stars are there the next time");
  assert.equal(again.total("isrike"), 2);
  kept.set([...kept.keys()][0], "{not json");
  assert.equal(new M.StarBook(storage).total("gron-borg"), 0);
  assert.equal(new M.StarBook(null).record("x", "y", 3), true, "without storage the stars are kept for the sitting");
}

// the pictures: every drawing is a rectangle of squares, and there is one of every kind of building
for (const [name, rows] of Object.entries(ICON_ROWS)) {
  assert.equal(new Set(rows.map((row) => row.length)).size, 1, name + " is drawn square");
}
for (const kind of ["arch", "castle", "pyramid", "village", "windmill", "tower", "temple", "obelisks", "bridge"]) {
  for (const theme of WORLD_THEMES) assert(buildingIcon(kind, theme.id).includes("<rect"), kind + " in " + theme.id);
}
assert.notEqual(starIcon(true), starIcon(false));

// ---- 2. The game ------------------------------------------------------------------------------

const noop = () => {};
const sounds = [];
const audio = {
  hit: noop,
  whoosh: noop,
  explode: noop,
  cheer: () => sounds.push("cheer"),
  collapse: noop,
  blockHit: noop,
  gate: noop,
  sparkle: () => sounds.push("sparkle"),
};
let hint = "";
let choices = 0;
const rewards = [];
const ctx = {
  assets: {},
  audio,
  renderer: {},
  overlay: {},
  setHint: (t) => { hint = t; },
  setChoice: (c) => { if (c) choices += 1; },
  showResults: noop,
  showStats: noop,
  switchMode: noop,
  enterWorld: noop,
  onPonyReward: noop,
  onPonySelect: noop,
  onTrainResults: noop,
  reward: (r) => rewards.push(r),
};

function play(mode, shot, maxFrames = 3000) {
  mode.onShot({ source: "test", at: 0, ...shot });
  let frames = 0;
  while (mode.phase !== "ready" && mode.phase !== "milestone" && frames < maxFrames) {
    mode.update(1 / 60);
    frames += 1;
  }
  assert(mode.phase === "ready" || mode.phase === "milestone", "the shot is played out (" + mode.phase + " after " + frames + " frames)");
  if (mode.phase === "milestone") mode.phase = "ready";
  return frames;
}

const STRAIGHT = { speed: 0.62, direction: 0, loft: 0.3 };

// -- the world's part, on the first building of each world
for (const theme of WORLD_THEMES) {
  setPlayerProfile("kids");
  const mode = new BlocksMode(audio, ctx);
  mode.setWorld(theme.id);
  const world = mode.world;
  const vs = world.voxelSize;
  assert(mode.mission, theme.id + ": the open world begins with a mission");
  const lm = mode.mission.lm;
  assert.equal(lm.kind, "arch", theme.id + ": the first mission is the gate before the tee");
  assert(Math.abs(Math.hypot(lm.x - mode.liePos.x, lm.z - mode.liePos.z) - 48) < 6);

  // every landmark in sight knows what it is, stands on the land (not on a tree's crown, clipped by
  // the sky), and its shape counts the blocks it has
  let seen = 0;
  for (let cx = -3; cx <= 3; cx++) {
    for (let cz = -3; cz <= 3; cz++) {
      const at = world.nearestIntactLandmark(cx * 48, cz * 48);
      if (!at) continue;
      const shape = world.landmarkShape(at.landmark);
      if (!shape) continue;
      seen += 1;
      assert(at.landmark.kind, theme.id + ": " + at.landmark.name + " has a kind");
      assert.equal(shape.count, at.landmark.remainingBlocks, at.landmark.name + ": its shape counts its blocks");
      if (at.landmark.kind !== "bridge") {
        const land = Math.max(world.landmarkGroundY(at.landmark), world.seaLevel * vs);
        assert(shape.minY <= land + 1e-6, theme.id + ": " + at.landmark.name + " stands on the land (foot " + shape.minY + ", land " + land + ")");
      }
    }
  }
  assert(seen >= 20, theme.id + ": landmarks all round the tee (" + seen + ")");

  // the aim is at blocks, not at the gate's opening
  const shape0 = world.landmarkShape(lm);
  const aimed = world.landmarkAimPoint(lm, mode.liePos.x, mode.liePos.z, mode.liePos.y);
  assert(aimed);
  let stack = 0;
  const v = world.worldToVoxel(aimed.x, 0, aimed.z);
  for (let iy = 0; iy < 20; iy++) if (world.landmarkAt(v.ix, iy, v.iz) === lm) stack += 1;
  assert(stack >= 5, theme.id + ": the aim is at a post of the gate (" + stack + " blocks)");
  assert(Math.abs(aimed.x - shape0.centerX) > vs, theme.id + ": not at the opening in its middle");

  // a slice of it crumbles: at least what was asked, from top to bottom. Dynamite is never picked
  // out by it; a piece goes only when the blocks that held it up are gone
  const hits = [];
  const demolished = [];
  const before = lm.remainingBlocks;
  const res = world.crumbleLandmark(lm, aimed.x, shape0.minY + vs, aimed.z, 12, hits, demolished);
  assert(res.removed >= 12 && before - lm.remainingBlocks === res.removed);
  const shape1 = world.landmarkShape(lm);
  assert(shape1.tnt.length >= 1, theme.id + ": the far post keeps its dynamite");
  assert(shape1.maxY >= shape0.maxY - vs, theme.id + ": what is left stands as tall as it did");
  assert(hits.slice(0, 12).every((h) => h.id !== Block.TNT), "the blocks that crumble are not dynamite");

  // it comes down a layer at a time until nothing stands
  let layers = 0;
  while (world.collapseLandmarkTop(lm, 1, hits) > 0) layers += 1;
  assert(layers >= 5 && layers <= 20);
  assert.equal(world.landmarkShape(lm), null);
  assert.equal(lm.remainingBlocks, 0);
  mode.dispose();
}

// -- a child: two hits bring the gate down, with a life bar that says so and stars at the end
{
  setPlayerProfile("kids");
  const mode = new BlocksMode(audio, ctx);
  mode.start();
  assert.equal(mode.playMode, "open");
  const first = mode.mission.lm;
  assert.match(hint, new RegExp(first.name), "the line at the top names the building");
  assert.deepEqual(mode.missionInfo(), { name: first.name, shots: 0, life: 1, starsInReach: 3, won: false });

  rewards.length = 0;
  play(mode, STRAIGHT);
  let info = mode.missionInfo();
  assert.equal(info.name, first.name, "the mission is the same building until it is down");
  assert.equal(info.shots, 1);
  assert(info.life <= 0.5 + 1e-9, "a child's hit takes half the life bar at the least (" + info.life + ")");
  assert(info.life > 0, "and one hit does not bring a whole gate down");
  assert(rewards.some((r) => r.hit), "the hit counts for the player");
  // the ball is set down a little way out from the walls, level with them and with nothing in the way
  {
    const shape = mode.world.landmarkShape(first);
    const away = Math.hypot(mode.liePos.x - shape.centerX, mode.liePos.z - shape.centerZ) - shape.radius;
    assert(away >= M.standOff(true).near * 0.8 - 1e-6 && away <= M.standOff(true).out + 10, "set down " + away.toFixed(1) + " m from the walls");
    assert(Math.abs(mode.liePos.y - shape.minY) <= 3.1, "level with the building's foot");
  }

  sounds.length = 0;
  rewards.length = 0;
  const frames = play(mode, STRAIGHT);
  assert.equal(first.demolished, true);
  assert.equal(mode.world.landmarkShape(first), null, "nothing of the gate is left standing");
  assert.equal(mode.missionsDone, 1);
  assert.equal(mode.missionStars, 3, "two balls from 48 m: three stars");
  assert(rewards.some((r) => r.coins === 3), "the stars are paid in coins");
  assert(sounds.includes("cheer"));
  assert.equal(sounds.filter((s) => s === "sparkle").length, 3, "a chime for each star");
  assert(frames > 4 * 60, "the game waits for the building to come down and for its stars (" + frames + " frames)");
  info = mode.missionInfo();
  assert(info && info.name !== first.name && info.shots === 0 && info.life === 1, "the next building is the next mission");
  assert.match(hint, new RegExp(info.name));
  mode.dispose();
}

// -- a child who misses loses a star at a time, never the last, and is not left where the ball cannot get on
{
  setPlayerProfile("kids");
  const mode = new BlocksMode(audio, ctx);
  mode.start();
  const first = mode.mission.lm;
  const wide = { speed: 0.5, direction: 1.1, loft: 0.3 };
  const reach = [];
  for (let i = 0; i < 7; i++) {
    play(mode, applyPlayerProfileToShot({ source: "test", at: 0, ...wide }, "kids"));
    reach.push(mode.missionInfo().starsInReach);
    assert.equal(mode.missionInfo().name, first.name);
    assert.equal(mode.missionInfo().life, 1, "a miss costs the ball and nothing else");
  }
  assert.deepEqual(reach, [3, 3, 3, 2, 2, 1, 1], "from 48 m a child has four balls for three stars and six for two");
  // the ball that got no nearer was carried to the building
  const shape = mode.world.landmarkShape(first);
  assert(Math.hypot(mode.liePos.x - shape.centerX, mode.liePos.z - shape.centerZ) < shape.radius + M.standOff(true).out + 10);
  // and from there even a ball that only rolls brings it down in two
  const roll = applyPlayerProfileToShot({ source: "test", at: 0, speed: 0.1, direction: 0, loft: 0.05, ballSpeedMs: 6, launchAngle: 0.03 }, "kids");
  play(mode, roll);
  assert(mode.missionInfo().life <= 0.5 + 1e-9, "a rolling ball that reaches the wall is a hit");
  play(mode, roll);
  assert.equal(first.demolished, true);
  assert.equal(mode.missionStars, 1, "nine balls: one star");
  mode.dispose();
}

// -- a ball the player aims somewhere else is a walk in the world: it costs no star and is played where it lies
{
  setPlayerProfile("kids");
  const mode = new BlocksMode(audio, ctx);
  mode.start();
  const first = mode.mission.lm;
  mode.aimAtWorldPoint(70, 0);
  const beforeX = mode.liePos.x;
  play(mode, { speed: 0.55, direction: 0, loft: 0.16 });
  assert(mode.liePos.x - beforeX > 25, "the ball lies where it flew");
  assert.deepEqual([mode.missionInfo().name, mode.missionInfo().shots, mode.missionInfo().starsInReach], [first.name, 0, 3]);
  mode.dispose();
}

// -- a grown-up: a hit takes a third at the least, and every building in a walk through each world comes down
for (const profile of ["adult", "kids"]) {
  setPlayerProfile(profile);
  for (const theme of WORLD_THEMES) {
    const mode = new BlocksMode(audio, ctx);
    mode.setWorld(theme.id);
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let balls = 0;
    let most = 0;
    let onThis = 0;
    while (mode.missionsDone < 5 && balls < 60) {
      const m = mode.mission;
      assert(m, theme.id + ": there is always a next building");
      const life = mode.missionInfo().life;
      const raw =
        profile === "kids"
          ? { speed: 0.12 + rnd() * 0.3, direction: (rnd() - 0.5) * 0.3, loft: 0.1 + rnd() * 0.4 }
          : { speed: 0.5 + rnd() * 0.4, direction: (rnd() - 0.5) * 0.12, loft: 0.15 + rnd() * 0.3 };
      const done = mode.missionsDone;
      play(mode, applyPlayerProfileToShot({ source: "test", at: 0, ...raw }, profile));
      balls += 1;
      onThis += 1;
      if (mode.missionsDone > done) {
        most = Math.max(most, onThis);
        onThis = 0;
      } else if (mode.mission === m && mode.mission.touch) {
        const least = 1 / ((profile === "kids" ? 2 : 3) + (m.boss ? 1 : 0)); // a boss takes one hit more
        assert(life - mode.missionInfo().life >= least - 0.02, profile + " " + theme.id + ": a hit takes " + (life - mode.missionInfo().life).toFixed(2) + " of the bar");
      }
    }
    assert.equal(mode.missionsDone, 5, profile + " " + theme.id + ": five buildings down in " + balls + " balls");
    assert(most <= 8, profile + " " + theme.id + ": no building took more than eight balls (" + most + ")");
    assert(mode.missionStars >= 5 && mode.missionStars <= 15);
    mode.dispose();
  }
}

// -- nothing in the way, a boss after three buildings, and a power ball that is kept until it hits
for (const theme of WORLD_THEMES) {
  setPlayerProfile("kids");
  const mode = new BlocksMode(audio, ctx);
  mode.setWorld(theme.id);
  const swing = applyPlayerProfileToShot({ source: "test", at: 0, speed: 0.35, direction: 0, loft: 0.3 }, "kids");
  let bossBalls = 0;
  let hadPower = false;
  let boss = null;
  let coins = 0;
  for (let i = 0; i < 50 && !boss?.lm.demolished; i++) {
    boss = mode.boss ?? boss;
    const m = mode.mission;
    coins = mode.missionStars;
    const shape = mode.world.landmarkShape(m.lm);
    assert(mode.world.groundHeight(mode.liePos.x, mode.liePos.z) >= mode.world.terrainVoxelHeight(mode.liePos.x, mode.liePos.z) * mode.world.voxelSize - 0.1, "the ball does not lie in a crater");
    if (i > 0) {
      const lane = [mode.liePos.x, mode.liePos.z, shape.centerX, shape.centerZ, shape.radius];
      assert.equal(mode.world.clearLane(...lane, []), 0, theme.id + ": no tree is left before " + m.lm.name);
      if (m.lm.kind !== "bridge") assert.equal(mode.world.lookAlongLane(m.lm, ...lane).building, false, theme.id + ": no other building before " + m.lm.name);
    }
    if (mode.power && !hadPower) {
      hadPower = true;
      const kept = mode.power;
      play(mode, { speed: 0.4, direction: 1.4, loft: 0.3 });
      if (mode.mission === m && !m.touch) assert.equal(mode.power, kept, "a miss does not lose the power ball");
      continue;
    }
    const life = mode.missionInfo().life;
    if (m.boss) {
      bossBalls += 1;
      const b = mode.boss;
      const away = Math.hypot(mode.liePos.x - b.x, mode.liePos.z - b.z);
      assert(((mode.liePos.x - b.x) * b.faceX + (mode.liePos.z - b.z) * b.faceZ) / away > 0.7, theme.id + ": the boss is met face to face");
    }
    play(mode, swing);
    if (m.boss && !m.lm.demolished) assert(life - mode.missionInfo().life <= 0.52, "one ball takes half a boss at the most");
  }
  assert(boss?.lm.demolished, theme.id + ": the boss is beaten");
  // and the next world is there by itself, with a mission of its own and nothing to choose
  const next = WORLD_THEMES[(WORLD_THEMES.indexOf(theme) + 1) % WORLD_THEMES.length];
  assert.equal(mode.world.theme.id, next.id);
  assert.equal(mode.phase, "ready");
  assert.equal(choices, 0, "no signs to choose between");
  assert.equal(mode.boss, null);
  assert.equal(mode.mission.lm.kind, "arch");
  assert.deepEqual([mode.missionInfo().shots, mode.missionInfo().life], [0, 1]);
  assert(mode.missionStars > coins, "the stars are kept on the way");
  assert.equal(mode.world.round, next === WORLD_THEMES[0] ? 1 : 0, "round again there are other buildings");
  assert(bossBalls >= 2 && bossBalls <= 8, theme.id + ": in " + bossBalls + " balls");
  assert(hadPower, theme.id + ": the gold on the way there made a power ball");
  mode.dispose();
}

// -- the range has no missions, and a landmark there comes down all the same
{
  setPlayerProfile("kids");
  const mode = new BlocksMode(audio, ctx);
  mode.start();
  mode.setPlayMode("range");
  assert.equal(mode.missionInfo(), null);
  mode.aimAtWorldPoint(-8, -68);
  play(mode, { speed: 0.62, direction: 0, loft: 0.14 });
  assert.equal(mode.missionInfo(), null);
  assert.equal(mode.missionsDone, 0);
  for (const lm of mode.world.landmarks) {
    if (lm.demolished) assert.equal(mode.world.landmarkShape(lm), null, lm.name + " came down whole");
  }
  mode.setPlayMode("open");
  assert(mode.missionInfo(), "back in the open world the mission is there again");
  mode.dispose();
}

setPlayerProfile("kids");
console.log("blocksMissionTest OK: clear lanes, bosses and power balls; stars, life bar and star book; aim, crumble and collapse in 4 worlds; a child's and a grown-up's walk through each");
