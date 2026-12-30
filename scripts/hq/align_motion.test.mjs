import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { alignMotion } from "./align_motion.mjs";

const events = ["key autumn-ridge/1/summer/day/yellow", "done"];
const frames = [[16, 13, 1], [70, 14, 1], [16, 15, 1]];
function recording(t, continuous, raw) {
    const dir = mkdtempSync(join(tmpdir(), "sw-align-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(join(dir, "motion.json"), JSON.stringify({ events, rows: { continuous } }));
    const ticks = raw.map(([w, gpu, focus]) =>
        "[HQ_TIMING] wall=" + w + " gpu=" + gpu + " game=1 render=15 focus=" + focus);
    writeFileSync(join(dir, "engine.log"), ["[HQ_STAND] pond capture=512", ...ticks].join("\n"));
    return dir;
}

test("includes a hitch and excludes warmup despite duplicate first frame", t => {
    const dir = recording(t, frames, [frames[0], ...frames, frames[0]]);
    const { run } = alignMotion(dir);
    assert.deepEqual(run.map(tick => +tick[1]), [16, 70, 16]);
});
test("rejects a gap, ambiguous match or loss of focus", t => {
    assert.throws(() => alignMotion(recording(t, frames, [frames[0], frames[2]])), /Cannot align/);
    assert.throws(() => alignMotion(recording(t, frames, [...frames, ...frames])), /Cannot align/);
    const blurred = [[16, 13, 0]];
    assert.throws(() => alignMotion(recording(t, blurred, blurred)), assert.AssertionError);
});
