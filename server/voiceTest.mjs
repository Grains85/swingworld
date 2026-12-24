// The narrator: its lines, one voice at a time, the takes in turn, recorded clips only (a good voice
// or none: never the browser's synthetic one), and the manifest of clips kept in step with the catalogue.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const { allTakes, buildManifest, checkManifest, isLargeVoice, pickSayVoice } = await import("../scripts/voice/generate.mjs");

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

// 2. One voice at a time, and only ever a recorded one
{
  let now = 1000;
  let muted = false;
  let locale = "sv";
  const clips = [];
  const timers = [];
  // every take of every line recorded, as `npm run voice` leaves it
  const full = (loc) => Object.fromEntries(VOICE_LINE_IDS.map((id) => [id, VOICE_LINES[id][loc].map((_, i) => `${loc}/${clipStem(id, i)}.mp3`)]));
  const narrator = new Narrator({
    isMuted: () => muted,
    locale: () => locale,
    now: () => now,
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

  // a good voice or none: with no clips nothing is said, urgent or not, and nothing is left waiting
  assert.equal(narrator.say("nice"), false, "no manifest: silent");
  narrator.setManifest({});
  assert.equal(narrator.say("nice"), false, "an empty manifest: silent");
  assert.equal(narrator.say("level-up", true), false, "... an urgent line as well");
  narrator.setManifest({ en: full("en") });
  assert.equal(narrator.say("nice"), false, "clips in another language are not this language's voice");
  run(now + 20000);
  assert.deepEqual(clips, [], "nothing was played");
  assert.equal(timers.length, 0, "nothing waits");
  assert.equal("speak" in narrator.deps, false, "the narrator has no way to the browser's synthetic voice");

  narrator.setManifest({ sv: full("sv"), en: full("en") });
  assert.equal(narrator.say("nice"), true);
  assert.deepEqual(clips, ["sv/nice-1.mp3"], "the first take's clip");
  assert.equal(narrator.say("great"), false, "a line that comes while another is said is dropped");
  assert.equal(narrator.say("sticker", true), true, "an urgent one waits");
  assert.equal(narrator.say("level-up", true), true, "... and the latest urgent one is the one that waits");
  assert.equal(clips.length, 1);
  run(now + 5000);
  assert.deepEqual(clips.slice(1), ["sv/level-up-1.mp3"], "said once the line before is over");

  run(now + 2500);
  assert.equal(narrator.say("nice"), false, "the same line is not said again straight away");
  run(now + 9000);
  assert.equal(narrator.say("nice"), true);
  assert.equal(clips.at(-1), "sv/nice-2.mp3", "the next take, not the same sentence again");
  for (let i = 2; i < VOICE_LINES.nice.sv.length + 1; i++) {
    run(now + 20000);
    narrator.say("nice");
  }
  assert.equal(clips.at(-1), "sv/nice-1.mp3", "after the last take comes the first");

  run(now + 20000);
  muted = true;
  assert.equal(narrator.say("welcome"), false, "sound off: nothing is said");
  muted = false;
  narrator.setEnabled(false);
  assert.equal(narrator.say("welcome"), false, "narrator off: nothing is said");
  narrator.setEnabled(true);

  locale = "en";
  assert.equal(narrator.say("welcome"), true);
  assert.equal(clips.at(-1), "en/welcome-1.mp3", "the language of the game");

  // a line with clips for some takes only: those takes in turn, the others never
  locale = "sv";
  narrator.setManifest({ sv: { streak: ["sv/streak-1.m4a", "", "sv/broken-3.m4a"] } });
  assert.equal(clipFor({ sv: { streak: ["a.m4a"] } }, "sv", "streak", 0), "a.m4a");
  assert.equal(clipFor({ sv: { streak: ["a.m4a"] } }, "sv", "streak", 1), null);
  assert.equal(clipFor(null, "sv", "streak", 0), null);
  run(now + 20000);
  let before = clips.length;
  assert.equal(narrator.say("streak"), true);
  assert.deepEqual(clips.slice(before), ["sv/streak-1.m4a"]);
  run(now + 20000);
  narrator.say("streak");
  assert.deepEqual(clips.slice(before), ["sv/streak-1.m4a", "sv/broken-3.m4a"], "the take without a clip is passed over");
  // a clip that cannot be played is silence, and the next line does not wait for it
  assert.equal(narrator.say("streak"), false, "the same line is still not said twice running");
  before = clips.length;
  narrator.setManifest({ sv: { streak: ["sv/streak-1.m4a"], nice: ["sv/nice-1.m4a"] } });
  assert.equal(narrator.say("nice"), true, "a clip that failed does not keep the voice busy");
  assert.deepEqual(clips.slice(before), ["sv/nice-1.m4a"]);
  run(now + 20000);
  before = clips.length;
  assert.equal(narrator.say("try-again"), false, "a line with no clip is not said");
  assert.equal(clips.length, before);
}

// 2b. The say engine takes a large voice or none (the small ones every Mac has sound like a machine)
{
  const voices = [
    { name: "Alva", lang: "sv_SE" },
    { name: "Daniel", lang: "en_GB" },
    { name: "Samantha (Enhanced)", lang: "en_US" },
    { name: "Daniel (Enhanced)", lang: "en_GB" },
    { name: "Serena (Premium)", lang: "en_GB" },
  ];
  assert.equal(isLargeVoice("Alva (Premium)"), true);
  assert.equal(isLargeVoice("Alva"), false);
  assert.equal(pickSayVoice("sv", voices, null), null, "only the small Swedish voice: none");
  assert.equal(pickSayVoice("sv", [...voices, { name: "Alva (Enhanced)", lang: "sv_SE" }], null), "Alva (Enhanced)");
  assert.equal(pickSayVoice("en", voices, null), "Serena (Premium)", "Premium before Enhanced, the language's own country first");
  assert.equal(pickSayVoice("sv", voices, "Alva"), "Alva", "a voice named on the command line is taken as it is");
}

// 2c. The commentator of a golf round is a caption: there is no spoken mode
{
  const { getCommentaryMode, setCommentaryMode } = await import("../src/modes/fantasy/course/commentator.ts");
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) };
  try {
    assert.equal(getCommentaryMode(), "text");
    store.set("swingworld.commentary", "voice");
    assert.equal(getCommentaryMode(), "text", 'a saved "text + voice" is the caption');
    setCommentaryMode("off");
    assert.equal(getCommentaryMode(), "off");
  } finally {
    delete globalThis.localStorage;
  }
}

// 2d. Nothing in the game speaks with the browser's synthetic voice
{
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : /\.(ts|tsx|js|mjs)$/.test(e.name) ? [join(dir, e.name)] : []));
  const src = new URL("../src/", import.meta.url).pathname;
  const speaking = walk(src).filter((f) => /speechSynthesis|SpeechSynthesisUtterance/.test(readFileSync(f, "utf8")));
  assert.deepEqual(speaking.map((f) => f.slice(src.length)), [], "src/ uses the browser's speech synthesis");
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

console.log("voiceTest PASS (catalogue, silent without clips, one voice at a time, takes in turn, no synthetic voice, manifest)", { lines: VOICE_LINE_IDS.length, takes: allTakes().length });
