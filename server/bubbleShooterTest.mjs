// Bubble Shooter's rules (src/modes/arena/bubbleBoard.ts): the grid, the levels, the path of a shot,
// what pops and what falls, the aim help, and that the levels can be cleared with the shots given.
import assert from "node:assert/strict";

const B = await import("../src/modes/arena/bubbleBoard.ts");
const { COLS, MAX_ROWS, EMPTY, LAUNCH_D, cellIndex, cellX, cellD, rowLen, neighbours, emptyCells } = B;

// 1. The grid: rows of 13 and 12, six neighbours inside, touching bubbles one apart
{
  assert.equal(rowLen(0), COLS);
  assert.equal(rowLen(1), COLS - 1);
  assert.equal(neighbours(3, 5).length, 6);
  assert.equal(neighbours(0, 0).length, 2);
  for (const n of neighbours(4, 6)) {
    const dist = Math.hypot(cellX(n.r, n.c) - cellX(4, 6), cellD(n.r) - cellD(4));
    assert.ok(Math.abs(dist - 1) < 1e-9, "neighbours are one bubble apart");
  }
  assert.equal(cellX(0, 6), 0, "the middle bubble of an even row is in the middle");
}

// 2. Levels: mirrored, every bubble hangs from the ceiling, only the level's colours, patches to pop
for (let level = 1; level <= 14; level++) {
  const spec = B.buildLevel(level);
  const again = B.buildLevel(level);
  assert.deepEqual([...spec.cells], [...again.cells], "a level is the same every time");
  const n = B.countBubbles(spec.cells);
  assert.ok(n >= 30 && n <= 110, `level ${level} has a sensible number of bubbles (${n})`);
  const copy = spec.cells.slice();
  assert.equal(B.dropFloating(copy).length, 0, `level ${level}: nothing floats`);
  for (let r = 0; r < MAX_ROWS; r++) {
    for (let c = 0; c < rowLen(r); c++) {
      const v = spec.cells[cellIndex(r, c)];
      assert.ok(v === EMPTY || (v >= 0 && v < spec.colours));
      assert.equal(v, spec.cells[cellIndex(r, rowLen(r) - 1 - c)], `level ${level} is mirrored`);
    }
  }
  assert.ok(B.colourCounts(spec.cells).filter((k) => k > 0).length >= 3, `level ${level} has at least three colours`);
  assert.ok(spec.shots >= 8 && spec.shots <= 34, `level ${level}: ${spec.shots} shots`);
  assert.ok(B.buildLevel(level, true).shots > spec.shots, "the Barn profile gets more shots");
}

// 3. The shot: straight up sticks under the middle, a wide one comes off the wall, a full column fizzles
{
  const cells = emptyCells();
  for (let c = 0; c < COLS; c++) cells[cellIndex(0, c)] = c % 2;
  const up = B.traceShot(cells, 0);
  assert.equal(up.bounces, 0);
  assert.equal(up.cell.r, 1);
  assert.ok(Math.abs(cellX(up.cell.r, up.cell.c)) <= 0.5);
  assert.ok(Math.abs(up.length - (LAUNCH_D - cellD(1))) < 0.6);
  const wide = B.traceShot(cells, 1.0);
  assert.ok(wide.bounces >= 1, "a wide shot comes off a wall");
  assert.equal(wide.points.length, wide.bounces + 2);
  assert.ok(wide.cell && wide.cell.r === 1);
  const mirror = B.traceShot(cells, -1.0);
  assert.equal(cellX(mirror.cell.r, mirror.cell.c), -cellX(wide.cell.r, wide.cell.c), "left and right are mirror images");
  const empty = B.traceShot(emptyCells(), 0.3);
  assert.equal(empty.cell.r, 0, "on an empty board the bubble sticks to the ceiling");
  const mid = B.pointOnTrace(up, up.length / 2);
  assert.ok(Math.abs(mid.x) <= 0.26 && mid.d < LAUNCH_D && mid.d > cellD(1));
  // a column of bubbles down to the last row: the next one has nowhere to stick
  const full = emptyCells();
  for (let r = 0; r < MAX_ROWS; r++) full[cellIndex(r, r & 1 ? 5 : 6)] = r % 3;
  for (let r = 0; r < MAX_ROWS; r++) full[cellIndex(r, r & 1 ? 6 : 6)] = (r + 1) % 3;
  assert.equal(B.traceShot(full, 0).cell, null, "a shot under a full column fizzles");
}

// 4. Landing: three of a colour pop, what hung from them falls, two do not pop
{
  const cells = emptyCells();
  // ceiling: R R G G ... ; a blue pair hangs under the two reds
  cells[cellIndex(0, 5)] = 0;
  cells[cellIndex(0, 6)] = 0;
  cells[cellIndex(0, 7)] = 2;
  cells[cellIndex(1, 5)] = 3;
  cells[cellIndex(2, 5)] = 3;
  const landing = B.landBubble(cells, { r: 1, c: 6 }, 0);
  assert.equal(landing.popped.length, 3);
  assert.deepEqual(landing.popped.map((p) => p.step), [0, 1, 2], "the patch bursts outwards from the bubble that landed");
  assert.equal(landing.dropped.length, 2, "the blue pair hung from the reds");
  assert.equal(landing.cleared, false);
  assert.equal(B.countBubbles(cells), 1);
  assert.equal(B.landingPoints(landing, 1), 3 * B.POINTS_POP + 2 * B.POINTS_DROP);
  assert.equal(B.landingPoints(landing, 3), 3 * (3 * B.POINTS_POP + 2 * B.POINTS_DROP), "a run of popping shots multiplies");
  const stick = B.landBubble(cells, { r: 1, c: 7 }, 2);
  assert.equal(stick.popped.length, 0, "two of a colour only stick");
  assert.equal(B.landingPoints(stick, 4), 0);
  const last = B.landBubble(cells, { r: 1, c: 6 }, 2);
  assert.equal(last.popped.length, 3);
  assert.equal(last.cleared, true, "the last bubbles gone: the board is cleared");
}

// 5. Aim: across the board to an angle, targets, help, next colour
{
  const spec = B.buildLevel(1);
  assert.equal(B.angleForAim(spec.cells, 0), 0);
  assert.ok(B.angleForAim(spec.cells, 3) > 0 && B.angleForAim(spec.cells, -3) < 0);
  assert.ok(Math.abs(B.angleForAim(spec.cells, 3) + B.angleForAim(spec.cells, -3)) < 1e-9);
  assert.ok(Math.abs(B.angleForAim(spec.cells, 60)) <= B.MAX_AIM);
  // aimed at a column with nothing in the way, the bubble lands in that column
  for (const x of [-5, -2.5, 0, 1.5, 4]) {
    const t = B.traceShot(spec.cells, B.angleForAim(spec.cells, x));
    assert.ok(Math.abs(cellX(t.cell.r, t.cell.c) - x) <= 1.01, `aimed at ${x}, landed at ${cellX(t.cell.r, t.cell.c)}`);
  }
  for (let colour = 0; colour < spec.colours; colour++) {
    const targets = B.targetsFor(spec.cells, colour);
    for (let i = 0; i < targets.length; i++) if (targets[i]) assert.equal(spec.cells[i], colour);
  }
  // help: a shot that pops nothing is moved to one that does; one that pops is left alone
  let moved = 0;
  for (let i = -20; i <= 20; i++) {
    const a = i * 0.04;
    for (let colour = 0; colour < spec.colours; colour++) {
      const helped = B.assistAim(spec.cells, a, colour, 0.05, false);
      assert.ok(Math.abs(helped - a) <= 0.05 + 1e-9);
      if (B.shotGain(spec.cells, a, colour) > 0) assert.equal(helped, a);
      else if (helped !== a) {
        moved++;
        assert.ok(B.shotGain(spec.cells, helped, colour) > 0);
      }
      const keen = B.assistAim(spec.cells, a, colour, 0.12, true);
      assert.ok(B.shotGain(spec.cells, keen, colour) >= B.shotGain(spec.cells, a, colour) - 1.5);
    }
  }
  assert.ok(moved > 0, "the help moves some shots");
  const rand = B.mulberry32(5);
  const lone = emptyCells();
  lone[cellIndex(0, 3)] = 4;
  for (let i = 0; i < 20; i++) assert.equal(B.nextColour(lone, rand), 4, "only colours on the board come up");
  assert.equal(B.nextColour(lone, rand, 4), 4, "the only colour left comes even when it should wait");
  assert.equal(B.levelStars(true, 5, 16, 0, 60), 3);
  assert.equal(B.levelStars(true, 1, 16, 0, 60), 2);
  assert.equal(B.levelStars(false, 0, 16, 12, 60), 1);
  assert.equal(B.levelStars(false, 0, 16, 40, 60), 0);
}

// 5b. The comet: everything within its reach bursts, what hung from it falls, a run of three brings it
{
  // a block four rows deep: the comet flies straight up and bursts what is within its reach
  const cells = emptyCells();
  for (let r = 0; r < 4; r++) for (let c = 0; c < rowLen(r); c++) cells[cellIndex(r, c)] = (r + c) % 4;
  const before = B.countBubbles(cells);
  const trace = B.traceShot(cells, 0);
  const at = trace.points[trace.points.length - 1];
  const res = B.blastBubbles(cells, at);
  assert.ok(res.popped.length >= 6, `the comet bursts a handful (${res.popped.length})`);
  for (const p of res.popped) assert.ok(Math.hypot(cellX(p.r, p.c) - at.x, cellD(p.r) - at.d) <= B.COMET_RADIUS + 1e-9);
  for (let i = 1; i < res.popped.length; i++) assert.ok(res.popped[i].step >= res.popped[i - 1].step, "nearest first");
  assert.equal(B.countBubbles(cells), before - res.popped.length - res.dropped.length);
  assert.equal(B.dropFloating(cells.slice()).length, 0, "nothing is left floating after the blast");
  assert.ok(B.landingPoints(res, 2) > 0);
  // a column from the ceiling with an arm at its foot: the blast takes the column, the arm's end falls
  const arm = emptyCells();
  for (const [r, c] of [[0, 6], [1, 6], [2, 6], [3, 6], [3, 7], [3, 8], [3, 9]]) arm[cellIndex(r, c)] = 1;
  const armRes = B.blastBubbles(arm, { x: 0.25, d: cellD(3) });
  assert.equal(armRes.popped.length, 4);
  assert.equal(armRes.dropped.length, 2, "what hung from the burst bubbles falls");
  assert.equal(B.countBubbles(arm), 1);
  const lone = emptyCells();
  lone[cellIndex(0, 6)] = 0;
  assert.equal(B.blastBubbles(lone, { x: 0, d: 1.3 }).cleared, true, "the comet can clear the board");
  assert.equal(B.blastBubbles(emptyCells(), { x: 0, d: 0.5 }).popped.length, 0);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((n) => B.cometDue(n)), [false, false, false, true, false, false, true]);
  assert.equal(B.cometDue(1, 3), true, "the last three bubbles bring a comet whatever the run");
  assert.equal(B.cometDue(1, 4), false);
  assert.equal(B.cometDue(0, 0), false, "none when the board is clear");
  const spec = B.buildLevel(3);
  assert.ok(B.cometGain(spec.cells, 0) >= 5);
  assert.equal(B.countBubbles(spec.cells), B.countBubbles(B.buildLevel(3).cells), "weighing a comet shot leaves the board as it was");
}

// 6. Playable: someone who picks the best shot and misses it by a couple of degrees clears most levels
function play(level, kids, sigmaRad, seed) {
  const spec = B.buildLevel(level, kids);
  const cells = spec.cells.slice();
  const rand = B.mulberry32(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  let colour = B.nextColour(cells, rand);
  let shots = 0;
  while (shots < spec.shots && B.countBubbles(cells) > 0) {
    let best = 0;
    let bestGain = -1;
    for (let a = -1.1; a <= 1.1; a += 0.02) {
      const gain = B.shotGain(cells, a, colour);
      if (gain > bestGain) {
        bestGain = gain;
        best = a;
      }
    }
    let angle = best + gauss() * sigmaRad;
    angle = B.assistAim(cells, angle, colour, kids ? 0.14 : 0.035, kids);
    const t = B.traceShot(cells, angle);
    if (t.cell) B.landBubble(cells, t.cell, colour);
    shots++;
    colour = B.nextColour(cells, rand, colour);
  }
  return { cleared: B.countBubbles(cells) === 0, shots, of: spec.shots, left: B.countBubbles(cells), bubbles: B.countBubbles(spec.cells) };
}
{
  const report = [];
  for (let level = 1; level <= 8; level++) {
    let cleared = 0;
    let used = 0;
    const runs = 30;
    for (let s = 0; s < runs; s++) {
      const res = play(level, false, 0.045, 100 + s * 31 + level);
      if (res.cleared) cleared++;
      used += res.shots;
    }
    let kidsCleared = 0;
    for (let s = 0; s < runs; s++) if (play(level, true, 0.09, 700 + s * 17 + level).cleared) kidsCleared++;
    const spec = B.buildLevel(level);
    report.push(`L${level} ${spec.shape} ${B.countBubbles(spec.cells)}b ${spec.shots}s: ${cleared}/${runs} cleared, ${(used / runs).toFixed(1)} shots; kids ${kidsCleared}/${runs}`);
    if (!process.argv.includes("--report")) assert.ok(cleared >= runs * 0.4, `level ${level} can be cleared with the shots given (${cleared}/${runs})`);
    if (!process.argv.includes("--report")) assert.ok(kidsCleared >= runs * 0.5, `level ${level} can be cleared in the Barn profile (${kidsCleared}/${runs})`);
  }
  if (process.argv.includes("--report")) console.log(report.join("\n"));
}

console.log("bubbleShooterTest: ok");
