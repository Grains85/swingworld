// Localize the first reactive grass load. Keep the full run in the report
// so a fast landing never hides late frames elsewhere.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { alignMotion } from "./align_motion.mjs";

function report(dir) {
    const { frames, text, run } = alignMotion(dir);
    const first = run[0].index;
    const landing = /\[HQ_STAND\] bending patches=([1-9]\d*) /.exec(text.slice(first, run.at(-1).index));
    assert.ok(landing, "Missing rough landing in measured run");
    const i = run.findIndex(t => t.index >= first + landing.index);
    assert.ok(i >= 31 && i + 30 < run.length, "Incomplete landing window");
    const window = run.slice(i - 30, i + 31);
    const span = text.slice(run[i - 31].index, window.at(-1).index);
    return {
        run: basename(dir), frames: frames.length, late: frames.filter(([w]) => w > 1000 / 60).length,
        patches: +landing[1], windowFrames: window.length,
        maxWallMs: Math.max(...window.map(t => +t[1])),
        maxGameMs: Math.max(...window.map(t => +t[3])),
        meshWaits: (span.match(/Waiting on static mesh .*SM_(?:PressedSod|BentMeadow|DeepMeadow)/g) ?? []).length,
        flushes: (span.match(/FlushAsyncLoading\(/g) ?? []).length,
    };
}
const inputs = process.argv.slice(2);
assert.ok(inputs.length, "Provide one or more reference_motion output folders");
for (const dir of inputs) console.log(JSON.stringify(report(dir)));
