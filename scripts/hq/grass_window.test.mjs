import { test } from "node:test";
import assert from "node:assert/strict";
import { grassWindow } from "./grass_window.mjs";

function report(text) {
    return grassWindow({ text, run: [...text.matchAll(/frame=(\d+)/g)] });
}

test("clip to measured run, count all frames and preserve late frames elsewhere", () => {
    const stats = report("[HQ_GRASS_COUNT] frame=23 [HQ_GRASS_COUNT] frame=16 frame=17 frame=14 frame=14 frame=21");
    assert.deepEqual(stats, {events: 1, nearby:{frames:4, late:1, longestMs:17},
        other:{frames:2, late:2, longestMs:23}});
});

test("overlapping refreshes extend the window without duplicating frames", () => {
    const stats = report("frame=13 [HQ_GRASS_COUNT] frame=14 [HQ_GRASS_COUNT] frame=22 frame=14 frame=15");
    assert.equal(stats.events, 2);
    assert.deepEqual(stats.nearby, {frames:4, late:1, longestMs:22});
    assert.equal(stats.other.frames, 1);
});
