// Align an uninterrupted gameplay recording against the raw Unreal log.
// Require every wall/GPU pair, including phase transitions, to match.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export function alignMotion(dir) {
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
    return { frames, text, run, log };
}
