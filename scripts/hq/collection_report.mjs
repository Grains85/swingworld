// Report collections separately from all continuous frame times. Never
// subtract their cost from the frame budget or skip transition frames.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    return (sorted[mid] + sorted[sorted.length - 1 - mid]) / 2;
}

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
    const runs = [...log.slice(start).matchAll(/\[HQ_COLLECTION\] wall=([\d.]+) collection=([\d.]+)/g)];
    assert.ok(runs.length, "No collections observed after pond capture");
    const durations = runs.map(m => Number(m[2]));
    const late = frames.filter(([wall]) => wall > 1000 / 60);
    return {
        frames: frames.length, late: late.length,
        lateWithGpuAtLeast16ms: late.filter(([, gpu]) => gpu >= 16).length,
        afterPondCapture: {
            collections: runs.length, medianMs: median(durations),
            maximumMs: Math.max(...durations),
            lateCollectionFrames: runs.filter(m => Number(m[1]) > 1000 / 60).length,
        },
    };
}

const inputs = process.argv.slice(2);
assert.ok(inputs.length, "Provide one or more reference_motion output folders");
for (const dir of inputs) console.log(JSON.stringify(report(dir)));
