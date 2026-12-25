// The garden board game (Brädspelet): the turn-based rules (src/modes/train/classicGarden.ts).
import assert from "node:assert/strict";
const { GardenBoard, COLS, ROWS, ROW_M, LANE_DEG, MAX_HEARTS, stride, turnsToBreach } = await import("../src/modes/train/classicGarden.ts");

const rad = (deg) => (deg * Math.PI) / 180;

// 1. where a shot comes down: aim picks the lane, carry the row
assert.deepEqual(GardenBoard.cellOf(20, 0), { col: 2, row: 0 });
assert.deepEqual(GardenBoard.cellOf(29, 0), { col: 2, row: 0 });
assert.deepEqual(GardenBoard.cellOf(31, 0), { col: 2, row: 1 });
assert.deepEqual(GardenBoard.cellOf(160, rad(12)), { col: 4, row: 7 });
assert.deepEqual(GardenBoard.cellOf(100, rad(-6)), { col: 1, row: 4 });
assert.deepEqual(GardenBoard.cellOf(300, rad(-40)), { col: 0, row: 7 }, "long and wide still comes down on the far corner");
assert.equal(GardenBoard.cellOf(6, 0), null, "a ball that barely leaves the tee never reaches the board");
for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
  const a = GardenBoard.aimOf({ col: c, row: r });
  assert.deepEqual(GardenBoard.cellOf(a.carryM, rad(a.directionDeg)), { col: c, row: r }, "the rulers' numbers land on their square");
}
assert.equal(ROW_M, 20);
assert.equal(LANE_DEG, 6);

const foe = (b, kind, col, row, extra = {}) => {
  const hp = { walker: 1, runner: 1, brute: 3, sneak: 1, caller: 2 }[kind];
  const f = { id: 1000 + b.foes.length, kind, col, row, hp, maxHp: hp, age: 0, hidden: false, frozen: false, ...extra };
  b.foes.push(f);
  return f;
};
const empty = () => { const b = new GardenBoard(7); b.foes = []; b.pickups = []; b.incoming = []; b.queue = []; return b; };

// 2. each kind moves by its own rule
{
  const b = empty();
  const w = foe(b, "walker", 0, 7), r = foe(b, "runner", 1, 7), br = foe(b, "brute", 2, 7), s = foe(b, "sneak", 3, 7), c = foe(b, "caller", 4, 7);
  b.queue = [[], [], [], [], [], [], [], []]; // (keeps the level open; nobody new arrives)
  b.enemyStep();
  assert.deepEqual([w.row, r.row, br.row, s.row, c.row], [6, 5, 7, 6, 7], "walker 1, runner 2, brute and caller wait, sneak 1");
  assert.equal(s.hidden, true, "the sneak hides every other turn");
  const called1 = b.incoming.length;
  b.enemyStep();
  assert.deepEqual([w.row, r.row, br.row, s.row, c.row], [5, 3, 6, 5, 6]);
  assert.equal(s.hidden, false);
  assert(b.incoming.length + b.foes.length > 5 || called1 > 0 || b.incoming.some((a) => a.kind === "walker"), "the caller calls a walker every second turn");
  assert.equal(turnsToBreach({ kind: "runner", row: 3, age: 0, frozen: false }), 2);
  assert.equal(turnsToBreach({ kind: "walker", row: 3, age: 0, frozen: false }), 4);
  assert.equal(turnsToBreach({ kind: "brute", row: 0, age: 0, frozen: false }), 2, "a brute that has not had its waiting turn takes two");
  assert.equal(stride({ kind: "runner", age: 0, frozen: true }), 0, "a frozen one stands still");
}

// 3. a hit, a bounce to a neighbour, a hidden one, a brute's three hits
{
  const b = empty();
  const w = foe(b, "walker", 2, 3);
  let r = b.resolveShot({ col: 2, row: 3 });
  assert.equal(r.killed.length, 1);
  assert.equal(r.killed[0], w);
  assert.equal(b.score, 10);
  foe(b, "walker", 2, 3);
  r = b.resolveShot({ col: 1, row: 3 });
  assert.equal(r.killed.length, 1, "a ball on the square beside bounces on to it");
  assert.deepEqual(r.struck, { col: 2, row: 3 });
  foe(b, "walker", 2, 3);
  r = b.resolveShot({ col: 1, row: 2 });
  assert.equal(r.miss, "empty", "a diagonal neighbour is out of reach ...");
  r = b.resolveShot({ col: 0, row: 1 }, 2);
  assert.equal(r.killed.length, 1, "... but not with the Barn profile's longer bounce");
  const s = foe(b, "sneak", 4, 4, { hidden: true });
  r = b.resolveShot({ col: 4, row: 4 });
  assert.equal(r.miss, "hidden");
  assert.equal(b.foes.includes(s), true, "a hidden sneak cannot be hit");
  b.foes = [];
  const br = foe(b, "brute", 0, 5);
  assert.equal(b.resolveShot({ col: 0, row: 5 }).damaged[0].hp, 2);
  assert.equal(b.resolveShot({ col: 0, row: 5 }).damaged[0].hp, 1);
  assert.equal(b.resolveShot({ col: 0, row: 5 }).killed[0], br);
  assert.equal(b.resolveShot(null).miss, "short");
}

// 4. bomb and frost
{
  const b = empty();
  b.queue = [[], [], []];
  foe(b, "walker", 1, 3); foe(b, "runner", 2, 4); const br = foe(b, "brute", 3, 5); const far = foe(b, "walker", 4, 7);
  b.pickups.push({ id: 1, kind: "bomb", col: 2, row: 4 });
  const r = b.resolveShot({ col: 2, row: 4 });
  assert.equal(r.pickup, "bomb");
  assert.equal(r.blast.length, 9);
  assert.equal(r.killed.length, 2, "the bomb takes everything on the nine squares (two hits' worth)");
  assert.equal(br.hp, 1);
  assert.equal(b.foes.includes(far), true);
  b.pickups.push({ id: 2, kind: "frost", col: 0, row: 0 });
  b.resolveShot({ col: 0, row: 0 });
  const rows = b.foes.map((f) => f.row);
  b.enemyStep();
  assert.deepEqual(b.foes.map((f) => f.row), rows, "frozen: nobody moves for a turn");
  b.enemyStep();
  assert.notDeepEqual(b.foes.map((f) => f.row), rows, "and then they are off again");
}

// 5. reaching the patch costs a carrot; no carrots left is the end
{
  const b = empty();
  b.queue = [[], []];
  foe(b, "walker", 2, 0);
  const s = b.enemyStep();
  assert.equal(s.breached.length, 1);
  assert.equal(b.hearts, MAX_HEARTS - 1);
  assert.equal(b.foes.length, 0);
  for (let i = 0; i < MAX_HEARTS - 1; i++) { foe(b, "runner", i, 1); }
  b.enemyStep();
  assert.equal(b.hearts, 0);
  assert.equal(b.over, true);
}

// 6. nobody walks through anybody: one square, one foe
{
  const b = empty();
  b.queue = [[], [], [], []];
  const front = foe(b, "brute", 2, 3), behind = foe(b, "runner", 2, 5);
  b.enemyStep();
  assert.equal(front.row, 3);
  assert.equal(behind.row, 4, "the runner stops behind the brute that has not moved yet");
  b.enemyStep();
  assert.equal(front.row, 2);
  assert.equal(behind.row, 3);
}

// 7. who to shoot first
{
  const b = empty();
  const w = foe(b, "walker", 0, 2), r = foe(b, "runner", 1, 3), c = foe(b, "caller", 4, 7);
  assert.equal(b.mostUrgent(), r, "the runner two rows further out is at the patch first");
  b.foes = [w, c];
  w.row = 7;
  assert.equal(b.mostUrgent(), c, "with nobody close, the caller");
  const hid = foe(b, "sneak", 2, 0, { hidden: true });
  assert.notEqual(b.mostUrgent(), hid, "one that is hiding cannot be the one to shoot");
}

// 8. whole games: the same seed is the same game; a level is cleared by hitting what is most urgent;
//    never shooting loses; the arrivals shown are the ones that come
{
  const play = (seed, strategy, maxTurns = 400) => {
    const b = new GardenBoard(seed);
    let cleared = 0;
    for (let t = 0; t < maxTurns && !b.over; t++) {
      const promised = new Set(b.incoming.map((a) => a.kind + a.col));
      const cell = strategy(b);
      b.resolveShot(cell);
      const s = b.enemyStep();
      for (const f of s.spawned) assert(promised.has(f.kind + f.col), "only the arrivals that were shown come on (" + f.kind + f.col + ")");
      if (s.levelCleared) cleared += 1;
      const seen = new Set();
      for (const f of b.foes) {
        assert(f.col >= 0 && f.col < COLS && f.row >= 0 && f.row < ROWS, "everyone stays on the board");
        const k = f.col + "," + f.row;
        assert(!seen.has(k), "two on one square");
        seen.add(k);
      }
      assert(b.hearts >= 0 && b.hearts <= MAX_HEARTS);
    }
    return { b, cleared };
  };
  const urgent = (b) => {
    const bomb = b.pickups.find((p) => p.kind === "bomb" && b.foes.filter((f) => Math.abs(f.col - p.col) <= 1 && Math.abs(f.row - p.row) <= 1).length >= 2);
    if (bomb) return { col: bomb.col, row: bomb.row };
    const f = b.mostUrgent();
    return f ? { col: f.col, row: f.row } : { col: 2, row: 3 };
  };
  const a = play(11, urgent, 60), a2 = play(11, urgent, 60);
  assert.equal(a.b.score, a2.b.score, "same seed, same game");
  assert(a.cleared >= 2, "hitting the most urgent one every turn clears the first levels (cleared " + a.cleared + ")");
  let total = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) total += play(seed, urgent, 60).cleared;
  assert(total >= 12, "a perfect player gets well into the game on every seed (levels cleared: " + total + ")");
  const idle = play(11, () => null);
  assert.equal(idle.b.over, true, "never hitting anything loses the patch");
  assert(idle.b.turn < 40);
  const random = play(5, (b) => ({ col: (b.turn * 7) % COLS, row: (b.turn * 3) % ROWS }));
  assert.equal(random.b.over, true, "shooting anywhere at all does not hold the lawn for ever");
  console.log("gardenBoardTest OK: lanes by aim and rows by carry, five kinds with their own rules, bounce, bomb and frost, carrots, who to shoot first; perfect play clears", total, "levels over 6 seeds");
}
