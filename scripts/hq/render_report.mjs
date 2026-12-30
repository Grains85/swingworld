// Report all late frames and the render waits worth investigating.
// Overlapping thread durations cannot establish the cause of a hitch.
import assert from "node:assert/strict";
import { basename } from "node:path";
import { grassWindow } from "./grass_window.mjs";
import { alignMotion } from "./align_motion.mjs";
import { framePacing } from "./frame_pacing.mjs";

function stamp(line) {
    const m = line.match(/^\[(\d{4})\.(\d\d)\.(\d\d)-(\d\d)\.(\d\d)\.(\d\d):(\d{3})\]/m);
    assert.ok(m, "Missing Unreal timestamp");
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]);
}

const limit = 1000 / 60;
const inputs = process.argv.slice(2);
assert.ok(inputs.length, "Provide one or more reference_motion output folders");
for (const dir of inputs) {
    const { frames, run, log, text } = alignMotion(dir);
    const start = stamp(log);
    const late = run.filter(t => +t[1] > limit);
    const waits = late.filter(t => +t[4] > limit && +t[2] <= limit && +t[3] <= limit);
    const longest = waits.reduce((best, t) => !best || +t[1] > +best[1] ? t : best, null);
    const values = longest && {
        sinceLogMs: stamp(text.slice(text.lastIndexOf("\n", longest.index) + 1, longest.index)) - start,
        wall: +longest[1], gpu: +longest[2], game: +longest[3], render: +longest[4],
    };
    console.log(JSON.stringify({
        run: basename(dir), frames: frames.length, ...framePacing(frames),
        gpuOver: late.filter(t => +t[2] > limit).length,
        gameOver: late.filter(t => +t[3] > limit).length,
        grassRefresh: grassWindow({run, text}),
        renderOnlyOver: waits.length, longestRenderOnly: values,
    }));
}
