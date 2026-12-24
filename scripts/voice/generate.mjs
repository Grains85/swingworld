#!/usr/bin/env node
// ============================================================================
// Records the narrator's lines (src/core/voiceLines.ts) as clips under
// public/voice/<locale>/ and lists them in public/voice/manifest.json.
//
//   npm run voice                      every line, Swedish and English
//   npm run voice -- --locale sv       one language
//   npm run voice -- --force           record again what is already there
//   npm run voice -- --dry-run         say what would be recorded
//   npm run voice -- --check           only check the manifest against the catalogue (exit 1 on a fault)
//   npm run voice -- --voice "Alva (Premium)"   a voice by name (say engine), per run
//
// The game has a good voice or none: it plays these clips and never the browser's own synthetic
// voice, so a clip must be worth hearing. Two ways of making the sound:
//
//   elevenlabs   with ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID set: one request per take to the
//                ElevenLabs text-to-speech API, saved as mp3. The way to a voice that sounds like a
//                person. (Written from the API's documentation; not yet run against the service.)
//   say          macOS's own voices: `say` writes an AIFF, `afconvert` turns it into a small AAC
//                file. Only the large voices are used ("Alva (Premium)", "Alva (Enhanced)", installed
//                under System Settings > Accessibility > Spoken Content > System voice > Manage
//                voices); the small ones every Mac comes with (plain "Alva") sound like a machine
//                and are refused unless named with --voice.
//
// Clips recorded by a person work just as well: put them under public/voice/<locale>/ by the names
// --dry-run lists (m4a, mp3, ogg or wav) and run `npm run voice` to write the manifest.
//
// A language is listed in the manifest only when every take of every line has a clip: the game then
// plays clips for that language, and otherwise says nothing in it.
// ============================================================================
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const { VOICE_LINES, VOICE_LINE_IDS, clipStem } = await import(join(repo, "src/core/voiceLines.ts"));

const args = process.argv.slice(2);
const flag = (name) => args.includes("--" + name);
const value = (name, fallback) => {
  const i = args.indexOf("--" + name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};

const outDir = resolve(value("out", join(repo, "public/voice")));
const localeArg = value("locale", "all");
const locales = localeArg === "all" ? ["sv", "en"] : [localeArg];
if (!locales.every((l) => l === "sv" || l === "en")) {
  console.error("--locale must be sv, en or all");
  process.exit(2);
}
const EXTENSIONS = ["m4a", "mp3", "ogg", "wav"];
const LANG = { sv: "sv_SE", en: "en_GB" };
/** A large voice of the say engine: the only ones good enough to ship ("Alva (Premium)", "Daniel (Enhanced)"). */
export const isLargeVoice = (name) => /\((Premium|Enhanced)\)$/.test(name);

/** Every take of every line: { locale, id, take, text, stem }. */
export function allTakes(which = ["sv", "en"]) {
  const list = [];
  for (const locale of which) {
    for (const id of VOICE_LINE_IDS) {
      VOICE_LINES[id][locale].forEach((text, take) => list.push({ locale, id, take, text, stem: clipStem(id, take) }));
    }
  }
  return list;
}

/** The clip on disk for a take (a path under the voice folder, "sv/nice-1.m4a"), or null. */
function clipOnDisk(dir, t) {
  for (const ext of EXTENSIONS) {
    if (existsSync(join(dir, t.locale, t.stem + "." + ext))) return t.locale + "/" + t.stem + "." + ext;
  }
  return null;
}

/** The manifest for what is on disk: a language is in it only when it is complete. */
export function buildManifest(dir) {
  const manifest = {};
  const missing = [];
  for (const locale of ["sv", "en"]) {
    const lines = {};
    let complete = true;
    for (const t of allTakes([locale])) {
      const clip = clipOnDisk(dir, t);
      if (!clip) {
        complete = false;
        missing.push(t);
        continue;
      }
      (lines[t.id] ??= [])[t.take] = clip;
    }
    if (complete) manifest[locale] = lines;
  }
  return { manifest, missing };
}

/** Faults in a manifest: a line or take the catalogue does not have, a clip that is not on disk, a language with gaps. */
export function checkManifest(dir, manifest) {
  const faults = [];
  for (const [locale, lines] of Object.entries(manifest ?? {})) {
    if (locale !== "sv" && locale !== "en") {
      faults.push(`unknown language "${locale}"`);
      continue;
    }
    for (const [id, clips] of Object.entries(lines ?? {})) {
      const takes = VOICE_LINES[id]?.[locale];
      if (!takes) {
        faults.push(`${locale}: "${id}" is not a line in voiceLines.ts`);
        continue;
      }
      if (!Array.isArray(clips) || clips.length !== takes.length) faults.push(`${locale}/${id}: ${Array.isArray(clips) ? clips.length : 0} clips for ${takes.length} takes`);
      for (const clip of Array.isArray(clips) ? clips : []) {
        if (typeof clip !== "string" || !existsSync(join(dir, clip))) faults.push(`${locale}/${id}: ${clip} is not on disk`);
      }
    }
    for (const id of VOICE_LINE_IDS) if (!lines?.[id]) faults.push(`${locale}: no clips for "${id}"`);
  }
  return faults;
}

function sayVoices() {
  const out = execFileSync("say", ["-v", "?"], { encoding: "utf8" });
  // "Alva (Premium)      sv_SE    # Hej! Jag heter Alva."
  return out
    .split("\n")
    .map((line) => /^(.+?)\s{2,}([a-z]{2}_[A-Z]{2})\s/.exec(line))
    .filter(Boolean)
    .map((m) => ({ name: m[1].trim(), lang: m[2] }));
}

/** The say voice for a language: the one asked for by name, else the best large voice of it, else none. */
export function pickSayVoice(locale, voices, wanted) {
  if (wanted) return wanted;
  const large = voices.filter((v) => v.lang.startsWith(locale + "_") && isLargeVoice(v.name));
  // the language's own country first (sv_SE, en_GB), Premium before Enhanced
  const rank = (v) => (v.lang === LANG[locale] ? 0 : 2) + (v.name.endsWith("(Premium)") ? 0 : 1);
  return large.sort((a, b) => rank(a) - rank(b))[0]?.name ?? null;
}

function recordWithSay(text, voice, file) {
  const aiff = join(tmpdir(), "swingworld-voice-" + process.pid + ".aiff");
  try {
    execFileSync("say", ["-v", voice, "-o", aiff, text]);
    execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", "96000", aiff, file]);
  } finally {
    rmSync(aiff, { force: true });
  }
}

async function recordWithElevenLabs(text, file) {
  const key = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL_ID ?? "eleven_multilingual_v2" }),
  });
  if (!res.ok) throw new Error(`ElevenLabs answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

async function main() {
  const manifestPath = join(outDir, "manifest.json");
  if (flag("check")) {
    const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
    const faults = checkManifest(outDir, manifest);
    for (const f of faults) console.error("voice: " + f);
    const langs = Object.keys(manifest);
    console.log(faults.length ? `voice: ${faults.length} fault(s)` : `voice: manifest OK (${langs.length ? "clips for " + langs.join(", ") : "no clips yet: the narrator is silent"})`);
    process.exit(faults.length ? 1 : 0);
  }

  const wantElevenLabs = value("engine", process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID ? "elevenlabs" : "say") === "elevenlabs";
  const takes = allTakes(locales);
  const todo = takes.filter((t) => flag("force") || !clipOnDisk(outDir, t));
  if (flag("dry-run")) {
    for (const t of todo) console.log(`${t.locale}/${t.stem}  ${t.text}`);
    console.log(`voice: ${todo.length} of ${takes.length} takes to record (${wantElevenLabs ? "elevenlabs" : "say"})`);
    return;
  }

  let voices = [];
  if (!wantElevenLabs) {
    if (process.platform !== "darwin") {
      console.error("voice: the say engine needs macOS. On another system set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID, or run this on a Mac.");
      process.exit(2);
    }
    voices = sayVoices();
  } else if (!process.env.ELEVENLABS_API_KEY || !process.env.ELEVENLABS_VOICE_ID) {
    console.error("voice: the elevenlabs engine needs ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID.");
    process.exit(2);
  }

  for (const locale of locales) {
    const mine = todo.filter((t) => t.locale === locale);
    if (mine.length === 0) continue;
    mkdirSync(join(outDir, locale), { recursive: true });
    const voice = wantElevenLabs ? null : pickSayVoice(locale, voices, value("voice", null));
    if (!wantElevenLabs && !voice) {
      console.error(`voice: no Premium or Enhanced ${LANG[locale]} voice is installed, and the small ones are not good enough to ship. Install one (System Settings > Accessibility > Spoken Content > System voice > Manage voices), set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID, or name a voice with --voice. Skipping ${locale}: the game stays silent in it.`);
      continue;
    }
    console.log(`voice: ${locale}: ${mine.length} takes with ${wantElevenLabs ? "ElevenLabs" : voice}`);
    for (const t of mine) {
      // one clip per take: whatever was recorded for it before, in any format, goes
      for (const ext of EXTENSIONS) rmSync(join(outDir, locale, t.stem + "." + ext), { force: true });
      const file = join(outDir, locale, t.stem + (wantElevenLabs ? ".mp3" : ".m4a"));
      if (wantElevenLabs) await recordWithElevenLabs(t.text, file);
      else recordWithSay(t.text, voice, file);
      console.log(`  ${t.stem}  ${t.text}`);
    }
  }

  const { manifest, missing } = buildManifest(outDir);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  const stray = ["sv", "en"].flatMap((l) => (existsSync(join(outDir, l)) ? readdirSync(join(outDir, l)).filter((f) => !allTakes([l]).some((t) => f.startsWith(t.stem + "."))).map((f) => l + "/" + f) : []));
  if (stray.length) console.log("voice: files that are no line's clip (safe to delete): " + stray.join(", "));
  const done = Object.keys(manifest);
  console.log(`voice: manifest written (${done.length ? "clips for " + done.join(", ") : "no complete language yet: the narrator is silent"})` + (missing.length ? `; still missing ${missing.length} take(s), e.g. ${missing[0].locale}/${missing[0].stem}` : ""));
}

// run only when started as a script (the test imports the functions above)
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
