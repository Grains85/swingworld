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
