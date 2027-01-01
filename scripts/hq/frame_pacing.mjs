// Consecutive misses often matter more than an isolated late frame.
// Keep every frame in the count even when the following frame is faster.
import assert from "node:assert/strict";

export function framePacing(frames) {
    assert.ok(frames.length, "Empty live run");
    const limit = 1000 / 60;
    let late = 0, streak = 0, longest = 0, excess = 0, episodes = 0;
    const sorted = frames.map(([wall, , focus]) => {
        assert.ok(focus === 1 && Number.isFinite(wall) && wall > 0, "Invalid timing or focus");
        if (wall > limit) {
            if (streak === 0) episodes++;
            longest = Math.max(longest, ++streak);
            late++;
            excess += wall - limit;
        } else {
            streak = 0;
        }
        return wall;
    }).sort((a, b) => a - b);
    return {
        late, episodes, longest, excessMs: +excess.toFixed(3),
        p99Ms: sorted[Math.ceil(sorted.length * .99) - 1],
    };
}

// Keep diagnostic boundaries even when focus invalidates the entire run.
// Never feed a filtered subset of such a run into the acceptance metrics.
export function focusLoss(frames) {
    let count = 0, first = -1, last = -1, episodes = 0;
    for (let i = 0; i < frames.length; ++i) {
        if (frames[i][2] === 1) continue;
        if (first === -1) first = i;
        if (last < 0 || last !== i - 1) episodes++;
        last = i;
        count++;
    }
    return count ? { count, first, last, episodes } : null;
}
