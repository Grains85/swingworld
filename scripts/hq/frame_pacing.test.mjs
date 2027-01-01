import test from "node:test";
import assert from "node:assert/strict";
import { framePacing, focusLoss } from "./frame_pacing.mjs";

const samples = (...times) => times.map(t => [t, 10, 1]);

test("late frames count even after a short recovery frame", () => {
    assert.deepEqual(framePacing(samples(20, 10, 17, 18, 19)), {
        late: 4, episodes: 2, longest: 3, excessMs: 7.333, p99Ms: 20,
    });
});

test("nearest rank does not conceal an outlier in the late count", () => {
    const run = samples(...Array(99).fill(1000/60), 38);
    assert.equal(framePacing(run).p99Ms, 1000/60);
    assert.equal(framePacing(run).late, 1);
});

test("reject empty, unfocused and invalid samples", () => {
    for (const run of [[], [[9, 8, 0]], samples(NaN), samples(0)])
        assert.throws(() => framePacing(run));
});

test("diagnose focus gaps without dropping frames or accepting the run", () => {
    const run = samples(18,12,12,30,11,52);
    for (const i of [0,1,3,5]) run[i][2]=0;
    assert.deepEqual(focusLoss(run), {count:4,first:0,last:5,episodes:3});
    assert.equal(focusLoss(samples(10,11)),null);
    assert.equal(run.length,6);
    assert.throws(() => framePacing(run), /Invalid timing or focus/);
});
