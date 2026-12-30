import test from "node:test";
import assert from "node:assert/strict";
import { framePacing } from "./frame_pacing.mjs";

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
