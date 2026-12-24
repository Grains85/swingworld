// The narrator: its lines, one voice at a time, the takes in turn, recorded clips with the browser's
// voice as the fallback, and the manifest of clips kept in step with the catalogue.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, context);
  },
});

const { VOICE_LINES, VOICE_LINE_IDS, clipFor, clipStem } = await import("../src/core/voiceLines.ts");
const { Narrator } = await import("../src/core/narrator.ts");
const { allTakes, buildManifest, checkManifest } = await import("../scripts/voice/generate.mjs");

// 1. The catalogue: every line in both languages, short enough to say between two swings
for (const id of VOICE_LINE_IDS) {
  for (const locale of ["sv", "en"]) {
    const takes = VOICE_LINES[id][locale];
    assert.ok(Array.isArray(takes) && takes.length >= 1, `${id}/${locale} has a take`);
    for (const text of takes) {
      assert.ok(typeof text === "string" && text.trim() === text && text.length >= 3, `${id}/${locale}: "${text}"`);
      assert.ok(text.length <= 60, `${id}/${locale} is short: "${text}"`);
    }
    assert.equal(new Set(takes).size, takes.length, `${id}/${locale}: no take twice`);
  }
  assert.equal(VOICE_LINES[id].sv.length, VOICE_LINES[id].en.length, `${id}: as many takes in both languages`);
}
assert.equal(clipStem("nice", 0), "nice-1");

// 2. One voice at a time
{
  let now = 1000;
  let muted = false;
  let locale = "sv";
  const spoken = [];
  const clips = [];
  const timers = [];
  const narrator = new Narrator({
    isMuted: () => muted,
    locale: () => locale,
    now: () => now,
    speak: (text, loc) => spoken.push(loc + ":" + text),
    playClip: (path, failed) => {
      clips.push(path);
      if (path.includes("broken")) failed();
    },
    later: (fn, ms) => timers.push({ fn, at: now + ms }),
  });
  const run = (to) => {
    now = to;
    for (const t of timers.splice(0)) {
      if (t.at <= now) t.fn();
      else timers.push(t);
    }
  };

  assert.equal(narrator.say("nice"), true);
  assert.deepEqual(spoken, ["sv:" + VOICE_LINES.nice.sv[0]], "with no clip the browser's voice speaks the first take");
  assert.equal(narrator.say("great"), false, "a line that comes while another is said is dropped");
  assert.equal(narrator.say("sticker", true), true, "an urgent one waits");
  assert.equal(narrator.say("level-up", true), true, "... and the latest urgent one is the one that waits");
  assert.equal(spoken.length, 1);
  run(now + 5000);
  assert.deepEqual(spoken.slice(1), ["sv:" + VOICE_LINES["level-up"].sv[0]], "said once the line before is over");

  run(now + 2500);
  assert.equal(narrator.say("nice"), false, "the same line is not said again straight away");
  run(now + 9000);
  assert.equal(narrator.say("nice"), true);
  assert.equal(spoken.at(-1), "sv:" + VOICE_LINES.nice.sv[1], "the next take, not the same sentence again");
  for (let i = 2; i < VOICE_LINES.nice.sv.length + 1; i++) {
    run(now + 20000);
    narrator.say("nice");
  }
  assert.equal(spoken.at(-1), "sv:" + VOICE_LINES.nice.sv[0], "after the last take comes the first");

  run(now + 20000);
  muted = true;
  assert.equal(narrator.say("welcome"), false, "sound off: nothing is said");
  muted = false;
  narrator.setEnabled(false);
  assert.equal(narrator.say("welcome"), false, "narrator off: nothing is said");
  narrator.setEnabled(true);

  locale = "en";
  assert.equal(narrator.say("welcome"), true);
  assert.equal(spoken.at(-1), "en:" + VOICE_LINES.welcome.en[0], "the language of the game");

  // recorded clips: played when the manifest has one, the browser's voice when it cannot be played
  locale = "sv";
  narrator.setManifest({ sv: { streak: ["sv/streak-1.m4a", "sv/broken-2.m4a"] } });
  assert.equal(clipFor({ sv: { streak: ["a.m4a"] } }, "sv", "streak", 0), "a.m4a");
  assert.equal(clipFor({ sv: { streak: ["a.m4a"] } }, "sv", "streak", 1), null);
  assert.equal(clipFor(null, "sv", "streak", 0), null);
  run(now + 20000);
  const before = spoken.length;
  narrator.say("streak");
  assert.deepEqual(clips, ["sv/streak-1.m4a"]);
  assert.equal(spoken.length, before, "a clip that plays is not also spoken");
  run(now + 20000);
  narrator.say("streak");
  assert.deepEqual(clips, ["sv/streak-1.m4a", "sv/broken-2.m4a"]);
  assert.equal(spoken.at(-1), "sv:" + VOICE_LINES.streak.sv[1], "a clip that fails is spoken instead");
  run(now + 20000);
  narrator.say("try-again");
  assert.equal(spoken.at(-1), "sv:" + VOICE_LINES["try-again"].sv[0], "a line with no clip is spoken");
}

// 3. The manifest follows what is on disk, and a language is listed only when it is complete
{
  const dir = mkdtempSync(join(tmpdir(), "swingworld-voice-test-"));
  try {
    mkdirSync(join(dir, "sv"));
    mkdirSync(join(dir, "en"));
    const sv = allTakes(["sv"]);
    assert.equal(sv.length, VOICE_LINE_IDS.reduce((n, id) => n + VOICE_LINES[id].sv.length, 0));
    for (const t of sv) writeFileSync(join(dir, "sv", t.stem + ".m4a"), "x");
    writeFileSync(join(dir, "en", "nice-1.mp3"), "x");
    const { manifest, missing } = buildManifest(dir);
    assert.deepEqual(Object.keys(manifest), ["sv"], "Swedish is complete, English is not");
    assert.deepEqual(manifest.sv.nice, VOICE_LINES.nice.sv.map((_, i) => `sv/nice-${i + 1}.m4a`));
    assert.equal(missing.length, allTakes(["en"]).length - 1);
    assert.deepEqual(checkManifest(dir, manifest), []);
    assert.ok(checkManifest(dir, { sv: { ...manifest.sv, nonsense: ["sv/x.m4a"] } }).some((f) => f.includes("nonsense")));
    assert.ok(checkManifest(dir, { sv: { ...manifest.sv, nice: ["sv/nice-1.m4a"] } }).some((f) => f.includes("clips for")));
    assert.ok(checkManifest(dir, { en: { nice: ["en/nice-1.mp3", "en/gone.mp3", "a", "b", "c"] } }).some((f) => f.includes("not on disk")));
    const partial = { ...manifest.sv };
    delete partial.welcome;
    assert.ok(checkManifest(dir, { sv: partial }).some((f) => f.includes('no clips for "welcome"')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// 4. The manifest that ships is in step with the catalogue and with the clips in public/voice/
{
  const shipped = JSON.parse(readFileSync(new URL("../public/voice/manifest.json", import.meta.url), "utf8"));
  const faults = checkManifest(new URL("../public/voice/", import.meta.url).pathname, shipped);
  assert.deepEqual(faults, [], "public/voice/manifest.json: " + faults.join("; "));
}

console.log("voiceTest PASS (catalogue, one voice at a time, takes in turn, clips and fallback, manifest)", { lines: VOICE_LINE_IDS.length, takes: allTakes().length });
