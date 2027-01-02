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
const { BOSSES, bossRows } = await import("../src/modes/arena/blocks/bosses.ts");
const { CHALLENGES, CHALLENGES_PER_WORLD, challengeName, iconOf } = await import("../src/modes/arena/blocks/challenges.ts");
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
  assert.match(hint, /ballonger/, "the line at the top says what to do next");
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
  assert.deepEqual(reach, [3, 2, 2, 1, 1, 1, 1], "assisted players have the same two shots for three stars and four for two at 48 m");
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
      } else if (mode.mission === m && mode.mission.touch && !m.targets) {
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

// -- the plan: eight challenges in every world, never the same thing to do twice in a row, the boss last
{
  assert.deepEqual(Object.keys(CHALLENGES).sort(), WORLD_THEMES.map((t) => t.id).sort());
  for (const [world, list] of Object.entries(CHALLENGES)) {
    assert.equal(list.length, CHALLENGES_PER_WORLD, world);
    assert.equal(list[list.length - 1].type, "boss", world + ": the boss is last");
    assert(new Set(list.map(iconOf)).size >= 7, world + ": at least seven different things");
    for (let i = 1; i < list.length; i++) assert.notEqual(iconOf(list[i]), iconOf(list[i - 1]), world + " " + (i + 1));
    for (const c of list) assert(challengeName(world, c).length > 2);
  }
}

// -- four bosses, none like another: every slice drawn square, dynamite where it can be hit, all of it buildable
{
  const seen = new Set();
  for (const theme of WORLD_THEMES) {
    const model = BOSSES[theme.id];
    const [rows, cols] = [model.slices[0].length, model.slices[0][0].length];
    assert(rows <= 11 && cols % 2 === 1 && cols <= 19, theme.id + ": " + cols + " x " + rows);
    for (const slice of model.slices) {
      assert.equal(slice.length, rows, theme.id);
      for (const row of slice) {
        assert.equal(row.length, cols, theme.id + ": " + row);
        for (const c of row) assert(c === "." || (model.blocks[c] !== undefined && model.colours[c]), theme.id + ": " + c);
        assert.equal([...row].reverse().join(""), row, theme.id + ": the same on both sides");
      }
    }
    const front = bossRows(model);
    assert(front.join("").includes("T"), theme.id + ": its dynamite is seen from the front");
    seen.add(front.join("\n").replace(/[^.]/g, "#"));
  }
  assert.equal(seen.size, 4, "each has a shape of its own");
}

// -- every one of the 32 can be jumped to, has nothing in its way, and is done by a child and by a grown-up
for (const profile of ["kids", "adult"]) {
  setPlayerProfile(profile);
  for (const theme of WORLD_THEMES) {
    for (let stage = 0; stage < CHALLENGES_PER_WORLD; stage++) {
      const where = profile + " " + theme.id + " " + (stage + 1);
      const mode = new BlocksMode(audio, ctx);
      mode.jumpTo(theme.id, stage);
      assert.equal(mode.gates().shot, false, "no ball is taken on the way");
      for (let i = 0; i < 2400 && mode.phase !== "ready"; i++) mode.update(1 / 60);
      const m = mode.mission;
      const spec = CHALLENGES[theme.id][stage];
      assert(m, where + ": there is a challenge");
      assert.deepEqual([mode.world.theme.id, mode.stage], [theme.id, stage]);
      if (spec.type === "target") assert.equal(m.targets?.kind, spec.kind, where);
      else if (spec.type === "boss") assert.equal(m.boss, true, where + ": the boss has come up");
      else assert.equal(m.lm.kind, spec.kind, where + ": the building of the plan");
      if (stage > 0) {
        const s = mode.missionShape;
        const view = mode.world.lookAlongLane(m.targets ? null : m.lm, mode.liePos.x, mode.liePos.z, s.centerX, s.centerZ, s.radius);
        assert.equal(view.building, false, where + ": no building in the way");
      }
      if (m.boss) {
        const b = mode.boss;
        const away = Math.hypot(mode.liePos.x - b.x, mode.liePos.z - b.z);
        assert(((mode.liePos.x - b.x) * b.faceX + (mode.liePos.z - b.z) * b.faceZ) / away > 0.7, where + ": met face to face");
      }
      if (m.targets) {
        const parts = [...mode.arrivingParts];
        assert(parts.length && parts.some(p=>p.mesh.position.y > p.y),where+" builds the targets");
        if (profile === "kids") {
          for (let frame=0;frame<174;frame++) mode.update(1/60);
          assert.equal(mode.arrivalAge,-1);
          assert(mode.camera.position.distanceTo(mode.computeReadyCamera().camPos)<.01);
          assert(parts.every(p=>p.mesh.position.y===p.y),where+" settles before play");
        }
      }
      let seed = 31 + stage * 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      rnd();
      let balls = 0;
      while (!m.won && balls < 14) {
        const life = mode.missionInfo().life;
        const raw =
          profile === "kids"
            ? { speed: 0.12 + rnd() * 0.3, direction: (rnd() - 0.5) * 0.3, loft: 0.1 + rnd() * 0.4 }
            : { speed: 0.4 + rnd() * 0.5, direction: (rnd() - 0.5) * 0.12, loft: 0.15 + rnd() * 0.3 };
        mode.onShot(applyPlayerProfileToShot({ source: "test", at: 0, ...raw }, profile));
        for (let i = 0; i < 2400 && !m.won && mode.phase !== "ready"; i++) mode.update(1 / 60);
        balls += 1;
        if (m.boss && !m.won) assert(life - mode.missionInfo().life <= 0.52, "one ball takes half a boss at the most");
      }
      assert(m.won, where + " (" + iconOf(spec) + "): done in " + balls + " balls");
      if (m.boss) assert(balls >= 2, "a boss is not beaten in one ball");
      // and the next one comes by itself
      const coins = choices;
      for (let i = 0; i < 2400 && !(mode.phase === "ready" && mode.mission && mode.mission !== m); i++) mode.update(1 / 60);
      const next = stage === CHALLENGES_PER_WORLD - 1 ? [WORLD_THEMES[(WORLD_THEMES.indexOf(theme) + 1) % 4].id, 0] : [theme.id, stage + 1];
      assert.deepEqual([mode.world.theme.id, mode.stage], next, where + ": the next challenge");
      assert.equal(choices, coins, "no signs to choose between");
      mode.dispose();
    }
  }
}

// -- a challenge stands in the same place whether it is come to or jumped to
{
  setPlayerProfile("kids");
  const a = new BlocksMode(audio, ctx);
  a.start();
  const swing = { speed: 0.62, direction: 0, loft: 0.3 };
  while (a.stage === 0) play(a, swing);
  const b = new BlocksMode(audio, ctx);
  b.jumpTo("gron-borg", 1);
  for (let i = 0; i < 2400 && b.phase !== "ready"; i++) b.update(1 / 60);
  assert(a.liePos.distanceTo(b.liePos) < 0.01);
  a.dispose();
  b.dispose();
}

// -- a power ball is kept until it hits
{
  setPlayerProfile("kids");
  const mode = new BlocksMode(audio, ctx);
  mode.start();
  mode.power = "bomb";
  play(mode, { speed: 0.4, direction: 1.4, loft: 0.3 });
  assert.equal(mode.power, "bomb", "a miss does not lose the power ball");
  play(mode, { speed: 0.62, direction: 0, loft: 0.3 });
  assert.notEqual(mode.power, "bomb", "a hit spends it");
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
console.log("blocksMissionTest OK: all 32 challenges by jump, as a child and as a grown-up; stars, life bar and star book; aim, crumble and collapse in 4 worlds; a child's and a grown-up's walk through each");
