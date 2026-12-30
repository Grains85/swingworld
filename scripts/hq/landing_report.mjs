// Localize the first reactive grass load. Keep the full run in the report
// so a fast landing never hides late frames elsewhere.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

function report(dir) {
    const { events, rows } = JSON.parse(readFileSync(join(dir, "motion.json"), "utf8"));
    assert.equal(events.at(-1), "done");
    assert.ok(events.includes("key autumn-ridge/1/summer/day/yellow"));
    const frames = rows.continuous;
    assert.ok(frames.length && frames.every(([wall, gpu, focus]) =>
        Number.isFinite(wall) && wall > 0 && Number.isFinite(gpu) && focus === 1));
    const log = readFileSync(join(dir, "engine.log"), "utf8");
    const start = log.lastIndexOf("[HQ_STAND] pond capture=");
    assert.ok(start >= 0, "Expected the summer mirror pond profile");
    const text = log.slice(start);
    const ticks = [...text.matchAll(/\[HQ_TIMING\] wall=([\d.]+) gpu=([\d.]+) game=([\d.]+) render=([\d.]+) focus=(\d+)/g)];
    const matches = ticks.flatMap((tick, i) =>
        +tick[1] === frames[0][0] && +tick[2] === frames[0][1] &&
        frames.every(([wall, gpu, focus], j) => {
            const t = ticks[i + j];
            return t && +t[1] === wall && +t[2] === gpu && +t[5] === focus;
        }) ? [i] : []);
    assert.equal(matches.length, 1, "Cannot align live run to engine timings");
    const run = ticks.slice(matches[0], matches[0] + frames.length);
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
