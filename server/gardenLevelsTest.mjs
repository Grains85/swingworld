// Trädgårdsförsvar 3D: the 99 levels carry on into each other without ever stopping or asking, and the
// whole way is played here: level 1, every boss, the finale, and the ball that starts it all again.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const noop = () => {};
const gl = new Proxy({}, { get: (o, k) => (k === "measureText" ? () => ({ width: 10 }) : k in o ? o[k] : () => gl), set: (o, k, v) => ((o[k] = v), true) });
const disk = new Map();
globalThis.window = {
  innerWidth: 1920, innerHeight: 1080, setTimeout: () => 0, clearTimeout: noop, addEventListener: noop, removeEventListener: noop, location: { search: "" },
  localStorage: { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) },
};
globalThis.document = { createElement: () => ({ getContext: () => gl, style: {}, width: 0, height: 0 }) };

const { LAST_LEVEL, LOOKS, BOSS_NAMES, ZOMBIES_PER_LEVEL, levelPlan, loadProgress } = await import("../src/modes/train/garden/levels.ts");
const { buildBoss, buildHat, buildZombie, buildFriend, buildBomb } = await import("../src/modes/train/garden/cast.ts");
const { GardenDefenceMode } = await import("../src/modes/train/GardenDefenceMode.ts");

// ---- the plan
{
  const seen = new Set();
  for (let n = 1; n <= LAST_LEVEL; n++) {
    const p = levelPlan(n);
    assert.equal(p.level, n);
    assert.ok(p.bosses.every((b) => BOSS_NAMES[b]), `level ${n}: its bosses exist`);
    assert.equal(new Set(p.bosses).size, p.bosses.length);
    const key = p.look.sv + "/" + p.bosses.join("+");
    assert.ok(!seen.has(key), `level ${n} (${key}) is like no other`);
    seen.add(key);
    if (n > 1) {
      const before = levelPlan(n - 1);
      assert.notEqual(p.look, before.look, `level ${n} looks different from the one before`);
      assert.notEqual(p.bosses[0], before.bosses[0], `level ${n} has another boss than the one before`);
    }
  }
  assert.deepEqual(levelPlan(LAST_LEVEL).bosses, ["emperor"]);
  assert.equal(levelPlan(10).bosses.length, 3, "a boss wave in every tenth level");
  assert.equal(new Set(LOOKS.map((l) => l.hat)).size, LOOKS.length);
}
for (const kind of Object.keys(BOSS_NAMES)) {
  const boss = buildBoss(kind);
  for (let t = 0; t < 3; t += 0.1) boss.animate(t, Math.max(0, 1 - t));
  boss.group.updateMatrixWorld(true);
  boss.group.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite), kind + " is all in place"));
}
for (const hat of [...LOOKS.map((l) => l.hat), "moss", "flowerpot", "birdhouse"]) {
  assert.ok(buildHat(hat).children.length > 0, hat);
  const z = buildZombie(hat, 0x4466aa, 1);
  for (const part of ["head", "hat", "leftArm", "rightArm", "leftLeg", "rightLeg"]) assert.ok(z.getObjectByName(part), `${hat}: the zombie has its ${part}`);
}
for (const kind of ["sunflower", "can", "hedgehog"]) assert.ok(buildFriend(kind).group.children.length > 3, kind);
for (const kind of ["rocket", "ice", "tomato", "slime", "tnt"]) assert.ok(buildBomb(kind).children.length > 2, kind);

// ---- the way from level 1 to 99
const asked = [];
const audio = new Proxy({}, { get: () => noop });
const ctx = {
  assets: {}, audio, renderer: {}, overlay: new Proxy({}, { get: () => noop }),
  setHint: noop, setChoice: (c) => c && asked.push("choice"), showResults: (show) => show && asked.push("results"), showStats: noop,
  switchMode: () => asked.push("switch"), enterWorld: () => asked.push("menu"), leave: () => asked.push("leave"),
  onPonyReward: noop, onPonySelect: noop, onTrainResults: noop,
};
const DT = 1 / 20;
{
  const trial = new GardenDefenceMode(audio, ctx);
  trial.start();
  const markers = () => trial.targets.update(trial.zombies, trial.bossOut, trial.camera);
  assert.equal(markers().boss, null);
  assert.equal(trial.targets.mesh.count, trial.alive(false).length);
  // Instance count alone passed when the row of trees painted over the
  // nearer markers. Check the actual draw order and hat alignment as well.
  const mesh = trial.targets.mesh;
  assert.ok(mesh.renderOrder > trial.zombieContainer.renderOrder);
  assert.equal(mesh.material.depthTest, true, "respect foreground depth");
  assert.equal(mesh.material.fog, false, "preserve the objective colour");
  trial.alive(false).forEach((z, i) => {
    const matrix = mesh.instanceMatrix.array;
    assert.ok(Math.abs(matrix[i * 16 + 12] - z.group.position.x) < 1e-5);
    assert.ok(Math.abs(matrix[i * 16 + 14] - z.group.position.z) < 1e-5);
  });
  const target = kind => trial.powerUps.find(p => p.kind === kind && p.active);
  assert.ok(!target("tnt"));
  trial.triggerPowerUp(target("slime"));
  const slowed = trial.zombies.find(z => z.slimeTimer > 0);
  assert.ok(slowed && !slowed.knocked);
  const before = slowed.z;
  trial.update(0.02);
  assert.ok(Math.abs(slowed.z - before - slowed.speed * 0.02 * 0.25) < 1e-6);
  for (let shot = 1; shot <= 9; shot++) {
    trial.shots = shot;
    trial.layBombs();
    assert.equal(!!target("tnt"), shot === 4 || shot === 9);
  }
  trial.detonateBall(target("tnt").group.position.clone());
  assert.equal(trial.lastPowerUp, "tnt");
  assert.ok(trial.zombies.every(z => z.knocked));
  // A defeated boss must advance progress, not shrink the wave total.
  trial.enterLevel(10, true);
  trial.levelKnocked = ZOMBIES_PER_LEVEL;
  trial.carryOn();
  assert.equal(markers(), null, "no markers below the lawn");
  for (const z of trial.alive(true)) z.rise = 0;
  assert.ok(markers().boss);
  assert.equal(trial.targets.mesh.count, 3);
  const nodes = new Map();
  trial.hud.root = { querySelector(sel) {
    if (!nodes.has(sel)) nodes.set(sel, { style: {}, dataset: {}, classList: { toggle: noop }, setAttribute: noop });
    return nodes.get(sel);
  } };
  const { getLocale, setLocale } = await import("../src/i18n/index.ts");
  const originalLocale = getLocale();
  setLocale("sv");
  trial.hud.level(trial.plan, 28, null);
  assert.equal(nodes.get(".gd-total").textContent, "Träffa 12 zombier till");
  trial.hud.level(trial.plan, 28, null, 29);
  assert.equal(nodes.get(".gd-total").textContent, "Träffa 1 zombie till");
  trial.showLevel();
  assert.equal(nodes.get(".gd-total").textContent, "Besegra 3 bossar");
  assert.equal(nodes.get(".gd-track i").style.width, "0%");
  for (const [index, boss] of trial.alive(true).entries()) {
    trial.shots++;
    trial.launchZombie(boss, boss.group.position.clone());
    assert.equal(nodes.get(".gd-track").dataset.progress, (index + 1) + "/3");
    markers();
    assert.equal(trial.targets.mesh.count, 2 - index, "flying bosses lose markers immediately");
    assert.equal(nodes.get(".gd-track i").style.width, (100 * (index + 1) / 3) + "%");
  }
  assert.match(nodes.get(".gd-total").textContent, /^0 /);
  setLocale("en");
  trial.hud.level(trial.plan, 40, 2);
  assert.equal(nodes.get(".gd-total").textContent, "Defeat 2 more bosses");
  trial.hud.level(trial.plan, 40, 1);
  assert.equal(nodes.get(".gd-total").textContent, "Defeat 1 more boss");
  setLocale(originalLocale);
  trial.hud.root = null;
  trial.dispose();
  disk.clear();
}
// Keep the tee sightlines clear at the opening and after replenishment.
{
  const trial = new GardenDefenceMode(audio, ctx);
  trial.start();
  const slope = o => o.x / (trial.teeCamPos.z - o.z);
  const spacing = () => {
    const lanes = trial.alive(false).map(slope).sort((a, b) => a - b);
    const pairs = lanes.slice(1).filter((x, i) => x - lanes[i] < .05).length;
    const obscured = lanes.filter(x => trial.powerUps.some(p => p.active && Math.abs(slope(p) - x) < .04)).length;
    return { pairs, obscured };
  };
  assert.equal(spacing().pairs, 0, "no overlapping chevrons in the first formation");
  const slime = trial.powerUps.find(p => p.kind === "slime");
  assert.ok(Math.abs(Math.atan2(slime.x, -slime.z)) < .44, "slime centre reachable inside the swing limit");
  assert.ok(trial.alive(false).every(z => Math.abs(slope(slime) - slope(z)) > .05), "slime has a clear opening");
  let seed = 247;
  const original = Math.random;
  let pairs = 0, obscured = 0;
  try {
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 100; i++) {
      trial.clearLawn();
      trial.enterLevel(i % LAST_LEVEL + 1, true);
      trial.shots = i;
      trial.fillLawn();
      for (let t = 0; t < 2; t++) {
        for (let frame = 0; frame < 40; frame++) trial.update(DT);
        assert.equal(trial.alive(false).length, 10);
        const snapshot = spacing();
        pairs += snapshot.pairs;
        obscured += snapshot.obscured;
      }
    }
  } finally {
    Math.random = original;
    trial.dispose();
    disk.clear();
  }
  assert.ok(pairs < 300 && obscured < 350, "avoid bunching up behind other targets");
  console.log("Garden tee projections at 2s and 4s", { pairs, obscured });
}

// Render preparation must not create live targets. A fast clear can happen
// before all three models have been staged, and a restart may abandon them.
{
  const trial = new GardenDefenceMode(audio, ctx);
  trial.start();
  trial.enterLevel(10, true);
  const crowd = trial.zombies.length;
  const first = trial.stageBoss();
  assert.ok(first && !first.parent);
  assert.ok(trial.pendingShaders.length > 0, "king has shader work to spread out");
  assert.equal(trial.stageBoss(), null, "one preparation per time window");
  assert.equal(trial.zombies.length, crowd);
  assert.equal(trial.alive(true).length, 0);
  trial.levelKnocked = ZOMBIES_PER_LEVEL;
  trial.carryOn();
  const bosses = trial.alive(true);
  assert.deepEqual(bosses.map(z => z.boss.kind), trial.plan.bosses);
  assert.equal(bosses[0].group, first, "first model reused");
  assert.equal(first.scale.y, trial.plan.bossScale);
  assert.equal(first.position.z, -30);
  assert.equal(trial.pendingShaders.length, 0, "clear deferred work on early activation");
  assert.equal(trial.stagedBosses.size, 0);
  assert.equal(trial.stageBoss(), null);
  trial.restart();
  const abandoned = trial.stageBoss();
  let disposed = 0;
  abandoned.traverse(o => o.geometry?.addEventListener("dispose", () => disposed++));
  trial.restart();
  assert.ok(disposed > 0, "restart releases unused geometry");
  assert.equal(trial.stagedBosses.size, 0);
  assert.ok(trial.stageBoss());
  trial.dispose();
  assert.equal(trial.stagedBosses.size, 0);
  disk.clear();
}
const mode = new GardenDefenceMode(audio, ctx);
mode.start();
assert.equal(mode.plan.level, 1);

/** Plays one ball and waits for the tee to be free again; hands back the longest the player had to wait. */
function swing(speed, direction) {
  assert.ok(mode.gates().shot, "a ball can be hit");
  mode.onShot({ at: 0, speed: 0.6, direction, loft: 0.28, source: "test", ballSpeedMs: speed, launchAngle: 0.2 });
  let waited = 0;
  let flown = false;
  for (; waited < 30 && !(mode.gates().shot && flown); waited += DT) {
    mode.update(DT);
    flown ||= mode.phase !== "shot";
    if (mode.phase === "finale") return waited;
  }
  return waited;
}

const swings = [];
let longest = 0;
let count = 0;
let level = 1;
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
let most = 0;
let fewest = 99;
while (mode.phase !== "finale") {
  // (somebody like the ones at the screen: any speed, any direction, and a few seconds between the balls)
  longest = Math.max(longest, swing(14 + random() * 44, (random() - 0.5) * 1.2));
  count += 1;
  for (let i = 0; i < 4 / DT && mode.phase === "ready"; i++) mode.update(DT);
  const there = mode.zombies.filter((z) => !z.knocked).length;
  if (mode.phase !== "finale") fewest = Math.min(fewest, there);
  most = Math.max(most, mode.zombies.length);
  if (mode.plan.level !== level) {
    assert.equal(mode.plan.level, level + 1, "one level at a time");
    assert.equal(JSON.parse(disk.get("swingworld.garden3d")).level, level + 1, "the level is kept");
    level += 1;
    swings.push(count);
    count = 0;
  }
  assert.ok(count < 90, `level ${level} comes to an end`);
}
swings.push(count);
assert.equal(level, LAST_LEVEL);
assert.deepEqual(asked, [], "nothing is ever asked on the way");
assert.ok(longest < 6, `the next ball is never more than a moment away (${longest.toFixed(1)} s)`);
assert.ok(fewest >= 1, "the lawn is never empty");
assert.ok(most <= 30, `the lawn holds ${most} zombies at most`);
const mean = swings.reduce((a, b) => a + b, 0) / swings.length;
assert.ok(mean > 12 && mean < 26, `a level is some fifteen to twenty swings (${mean.toFixed(1)})`);
assert.ok(Math.min(...swings) >= 7, `no level is over in a few swings (${Math.min(...swings)})`);

// ---- the finale, and the ball that starts it all again
assert.ok(!mode.gates().shot, "the finale is not skipped by a ball already on its way");
for (let t = 0; t < 6; t += DT) mode.update(DT);
assert.equal(mode.phase,"finale");
assert.ok(!mode.gates().shot, "no restart swing needed");
let restartTook = 0;
while (mode.phase === "finale" && restartTook < 20) {
  mode.update(DT);
  restartTook += DT;
}
assert.equal(mode.phase, "ready");
assert.equal(mode.plan.level, 1);
assert.equal(loadProgress().level, 1);
assert.ok(restartTook < 5);
assert.deepEqual(asked, [], "nor is anything asked at the end");
swing(35, 0);
assert.ok(mode.levelKnocked > 0, "and the game is on again");
mode.dispose();

// ---- coming back another evening, and starting over
{
  disk.set("swingworld.garden3d", JSON.stringify({ level: 37, shots: 5, zombies: 9, bosses: 1 }));
  const again = new GardenDefenceMode(audio, ctx);
  again.start();
  assert.equal(again.plan.level, 37, "the game goes on where it was left");
  again.restart();
  assert.equal(again.plan.level, 1, "Börja om is from level 1");
  assert.equal(loadProgress().level, 1);
  disk.set("swingworld.garden3d", "{broken");
  assert.equal(loadProgress().level, 1);
  again.dispose();
}

console.log(`gardenLevelsTest OK: 99 levels, ${Math.min(...swings)}-${Math.max(...swings)} swings each (${mean.toFixed(1)} on average), longest wait ${longest.toFixed(1)} s, ${fewest}-${most} zombies`);

// A marked boss behind a nearer zombie must be reachable by a junior.
// The party advances before onShot, so exercise actual alternating seats.
{
  const party = await import("../src/core/party.ts");
  const { setRoundPlayer } = await import("../src/modes/fantasy/course/roundSetup.ts");
  const { applyPlayerProfileToShot } = await import("../src/core/playerProfile.ts");
  party.setPartyCount(2);
  party.resetParty();
  setRoundPlayer(0, { assist: 1 });
  setRoundPlayer(1, { assist: 3 });
  const click = { x: 4, y: 0, z: -16 };
  for (const [seat, direction, landAt] of [[0, 0], [1, .05], [0, 0], [1, 1], [0, 0], [1, 0, click]]) {
    disk.clear();
    const lawn = new GardenDefenceMode(audio, ctx);
    lawn.start();
    lawn.levelKnocked = ZOMBIES_PER_LEVEL;
    lawn.carryOn();
    const boss = lawn.alive(true)[0];
    const front = lawn.alive(false)[0];
    front.x = 0;
    front.z = -15;
    for (let frame = 0; frame < 160; frame++) lawn.update(1 / 60);
    party.partyShot();
    assert.equal(party.getParty().shooter, seat);
    const shot = { source: "hardware", speed: .1, ballSpeedMs: 7, direction, loft: .2, launchAngle: .2, landAt };
    lawn.onShot(applyPlayerProfileToShot(shot, seat ? "kids" : "adult"));
    party.partyShotDelivered();
    if (landAt) assert.deepEqual(lawn.landAt, click);
    else if (!seat || direction === 1) assert.equal(lawn.landAt, null);
    else {
      assert.equal(lawn.landAt.z, boss.z);
      assert.ok(lawn.landAt.x > 0, "assistance retains the swing's lateral direction");
      for (let frame = 0; frame < 480 && lawn.phase === "shot"; frame++) lawn.update(1 / 60);
      assert.equal(boss.boss.hearts, 2, "one hit through the foreground crowd");
    }
    lawn.dispose();
  }
  console.log("Garden junior carry OK: mixed seats, interception, wide miss and click");
}

// A powerful junior shot used to fly over the whole opening crowd.
// Preserve adult launch, gentle shots, lateral aim and exact clicks.
{
  const party = await import("../src/core/party.ts");
  const { setRoundPlayer } = await import("../src/modes/fantasy/course/roundSetup.ts");
  const { applyPlayerProfileToShot } = await import("../src/core/playerProfile.ts");
  const { assistProfile } = await import("../src/modes/fantasy/course/ballDynamics.ts");
  party.setPartyCount(1);
  party.resetParty();
  const lawn = new GardenDefenceMode(audio, ctx);
  for (const level of [1, 3]) {
    setRoundPlayer(0, { assist: level });
    for (const speed of [8, 28, 45, 65]) for (const deg of [-20, 0, 20]) {
      lawn.restart();
      for (let i = 0; i < 60; i++) lawn.update(1 / 60);
      const event = applyPlayerProfileToShot({ source: "hardware", speed: speed / 70,
        ballSpeedMs: speed, direction: deg * Math.PI / 180, loft: .39, launchAngle: .39 },
        level === 3 ? "kids" : "adult");
      const direction = event.direction * assistProfile(level).directionKeep;
      lawn.onShot({ ...event, direction });
      if (level === 1 || speed === 8) assert.equal(lawn.landAt, null);
      else {
        const { x, z } = lawn.landAt;
        assert.ok(Math.abs(x + z * Math.tan(.62 * direction)) < 1e-6);
        for (let i = 0; i < 480 && lawn.phase === "shot"; i++) lawn.update(1 / 60);
        assert.equal(lawn.phase, "resolve");
        assert.ok(lawn.lastShotKnocked > 0, "junior overshoot " + [speed, deg]);
      }
    }
  }
  lawn.dispose();
}

// A blast with two diverging launches could leave an empty screen under the hit banner.
{
  const { setRoundPlayer } = await import("../src/modes/fantasy/course/roundSetup.ts");
  const { applyPlayerProfileToShot } = await import("../src/core/playerProfile.ts");
  const { assistProfile } = await import("../src/modes/fantasy/course/ballDynamics.ts");
  setRoundPlayer(0, { assist: 3 });
  const lawn = new GardenDefenceMode(audio, ctx);
  const original = Math.random;
  try {
    for (let k = 1; k <= 12; k++) {
      let state = 127 * k;
      Math.random = () => (state = state * 16807 % 2147483647) / 2147483647;
      lawn.restart();
      for (let i = 0; i < 60; i++) lawn.update(1 / 60);
      const event = applyPlayerProfileToShot({ source: "hardware", speed: .91, ballSpeedMs: 65,
        direction: (k % 3 - 1) * .34, loft: .39, launchAngle: .39 }, "kids");
      lawn.onShot({ ...event, direction: event.direction * assistProfile(3).directionKeep });
      for (let i = 0; i < 480 && lawn.phase === "shot"; i++) lawn.update(1 / 60);
      assert.ok(lawn.lastShotKnocked > 0);
      for (let frame = 1; frame <= 48; frame++) {
        lawn.update(1 / 60);
        if (![18, 33, 48].includes(frame)) continue;
        lawn.camera.updateMatrixWorld();
        const visible = lawn.zombies.filter(({ knocked, group }) => {
          if (!knocked || !group.visible) return false;
          const p = group.position.clone().set(0, 1.3, 0).applyQuaternion(group.quaternion)
            .add(group.position).project(lawn.camera);
          return Math.abs(p.x) < .82 && p.y > -.8 && p.y < .65 && Math.abs(p.z) < 1;
        });
        assert.equal(visible.length, lawn.lastShotKnocked, "blast framing " + [k, frame]);
      }
    }
  } finally {
    Math.random = original;
    lawn.dispose();
  }
}
