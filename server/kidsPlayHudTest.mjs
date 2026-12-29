// Static check for the shared Kids play HUD:
//  - every kids mini-game id has its own goal entry (icon, short Swedish goal, progress),
//  - every kids mini-game reports its real result through kidsResult(),
//  - a miss never fills progress or celebrates.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { kidsRewardFor } from "../src/ui/kidsResult.ts";

let fails = 0;
const fail = (m) => { fails++; console.error("FAIL", m); };

const hud = readFileSync("src/ui/kidsPlayHud.ts", "utf8");
const specsBlock = hud.slice(hud.indexOf("const SPECS"), hud.indexOf("};", hud.indexOf("const SPECS")));
const specIds = [...specsBlock.matchAll(/^\s+"?([a-z0-9-]+)"?:\s*\{ icon: "([a-z]+)", goal: "([^"]+)"/gm)].map((m) => ({ id: m[1], goal: m[3] }));

// mode id -> source file that owns the game's result
const OWNER = {
  "goal-shots": "src/modes/arena/FootballMode.ts",
  bowling: "src/modes/arena/BowlingMode.ts",
  dart: "src/modes/dart/DartMode.ts",
  bullseye: "src/modes/arena/TargetGameMode.ts",
  "duck-pond": "src/modes/arena/DuckPondMode.ts",
  "bubble-shooter": "src/modes/arena/BubbleShooterMode.ts",
  "mini-golf": "src/modes/arena/MiniGolfMode.ts",
  "driving-range": "src/modes/fantasy/DrivingRangeMode.ts",
  "horse-walk": "src/modes/pony/HorseForestWalkMode.ts",
  pony: "src/modes/pony/PonyMode.ts",
  "runt-hagen": "src/modes/pony/RuntHagenMode.ts",
  knattecupen: "src/modes/pony/KnattecupenMode.ts",
  hopptavling: "src/modes/pony/ShowJumpingMode.ts",
  galopplopp: "src/modes/pony/GallopRaceMode.ts",
  guldapplejakt: "src/modes/pony/GoldenAppleMode.ts",
  ponnyspa: "src/modes/pony/PonySpaMode.ts",
  "boss-battle": "src/modes/fantasy/BossBattleMode.ts",
  train: "src/modes/train/RailShooterMode.ts",
  robotfaltet: "src/modes/train/TrainMode.ts",
  zombietaget: "src/modes/train/ZombieTrainMode.ts",
  tradgardskriget: "src/modes/train/GardenWarMode.ts",
  "garden-3d": "src/modes/train/GardenDefenceMode.ts",
  "garden-adventure": "src/modes/train/GardenAdventureMode.ts",
  "crystal-front": "src/modes/scifi/CrystalFrontMode.ts",
  "desert-marksman": "src/modes/shooter/DesertMarksmanMode.ts",
};

for (const id of Object.keys(OWNER)) {
  const spec = specIds.find((s) => s.id === id);
  if (!spec) { fail(id + ": no goal entry in SPECS"); continue; }
  const words = spec.goal.replace(/[!?.]/g, "").trim().split(/\s+/).length;
  if (words > 3) fail(id + ": goal longer than 3 words: " + spec.goal);
  const src = readFileSync(OWNER[id], "utf8");
  if (!/kidsResult\(/.test(src)) fail(id + ": " + OWNER[id] + " never reports a result with kidsResult()");
}
for (const s of specIds) if (!OWNER[s.id]) fail(s.id + ": goal entry without an owner mapping in the test");

// The HUD must not celebrate on a timer or from hint text.
if (/shotPending|RESULT_RE|readGoal/.test(hud)) fail("kidsPlayHud.ts still guesses results (timer / hint text)");

const miss = kidsRewardFor("miss");
if (miss.reward) fail("kidsRewardFor(miss) gives a reward");
if (miss.word !== "NÄRA!") fail("miss word should be NÄRA!, got " + miss.word);
if (!kidsRewardFor("hit").reward || !kidsRewardFor("super").reward) fail("hit/super must give a reward");

// Every kidsResult("miss") call site exists in at least the games that can miss: sanity that misses are reported.
const missReporters = Object.values(OWNER).filter((f) => /kidsResult\([^;]*"miss"/.test(readFileSync(f, "utf8")));
if (missReporters.length < 8) fail("too few games report misses: " + missReporters.length);

if (fails) { console.error(fails + " failure(s)"); process.exit(1); }
console.log("kidsPlayHudTest: OK (" + Object.keys(OWNER).length + " kids games, " + missReporters.length + " report misses)");
