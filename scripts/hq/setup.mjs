// npm run hq            everything: gets what is missing, builds, starts Swingworld, and then builds HQ
//                       anew whenever something under unreal/ is changed (ctrl+c ends it)
// npm run hq:setup      builds the Unreal project under unreal/ and makes its content
// npm run hq:package    the same, and then a program of its own under hq/ (no Unreal needed to run it)
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findUnreal, swingworldApp } from "../../server/hq.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const project = path.join(root, "unreal/SwingworldHQ.uproject");
const win = process.platform === "win32";
const platform = win ? "Win64" : "Mac";
const watch = process.argv.includes("--watch");
const logs = path.join(root, "unreal/Saved/Setup");
mkdirSync(logs, { recursive: true });

/** Where things stand, for whoever reads along in unreal/Saved/Setup/status.txt. */
function status(text) {
  writeFileSync(path.join(logs, "status.txt"), `${new Date().toISOString()} ${text}\n`, { flag: "a" });
}
function stop(text) {
  console.error(`\n✗ ${text}`);
  status(`STOPPED ${text}`);
  process.exit(1);
}

if (!win && process.platform !== "darwin") stop("HQ byggs på Mac eller Windows.");
const engine = findUnreal();
if (!engine) stop("Hittar inte Unreal Engine. Installera 5.9 i Epic Games Launcher, eller sätt UE_ROOT till mappen (t.ex. /Users/Shared/Epic Games/UE_5.9).");
console.log(`Unreal: ${engine}`);
// (on the Mac, HQ starts from Swingworld.app so the Dock icon and the menu bar say Swingworld)
if (!win && swingworldApp(engine, root)) console.log("Swingworld.app: egen ikon och eget namn i Dock och menyrad");

/** Runs a program, its words going to a log as they come. */
function run(title, command, args, log) {
  console.log(`\n▶ ${title}`);
  status(`RUN ${log} ${title}`);
  // (a .bat goes through the shell on Windows, so everything with a space in it is quoted)
  const bat = win && command.endsWith(".bat");
  const quoted = (s) => (/[\s=]/.test(s) ? `"${s}"` : s);
  const child = bat ? spawn([command, ...args].map(quoted).join(" "), { cwd: root, shell: true }) : spawn(command, args, { cwd: root });
  const file = path.join(logs, log);
  const sink = createWriteStream(file);
  let out = "";
  const hear = (chunk) => {
    out += chunk;
    sink.write(chunk);
  };
  child.stdout.on("data", hear);
  child.stderr.on("data", hear);
  const began = Date.now();
  const beat = setInterval(() => process.stdout.write(`\r  ${Math.round((Date.now() - began) / 1000)} s `), 1000);
  return new Promise((resolve) => {
    let over = false;
    const done = (code, why) => {
      if (over) return;
      over = true;
      clearInterval(beat);
      process.stdout.write("\r            \r");
      sink.end(() => {
        status(`END ${log} code ${code}${why ? ` ${why}` : ""}`);
        resolve({ ok: code === 0, out, file, why });
      });
    };
    child.on("error", (e) => done(-1, e.message));
    // (not "close": Unreal leaves helpers running that hold on to its output for minutes)
    child.on("exit", (code) => setTimeout(() => done(code ?? -1), 400));
  });
}
function failed(r, what) {
  const lines = r.out.split("\n").filter((l) => /error|exception|traceback|\[HQ\]/i.test(l) && !/0 error/i.test(l));
  console.error(lines.slice(0, 40).join("\n") || r.why || r.out.slice(-3000));
  const text = `${what} Hela loggen: ${path.relative(root, r.file)}`;
  if (!watch) stop(text);
  console.error(`\n✗ ${text}`);
  return false;
}

if (!win) {
  const xcode = spawnSync("xcodebuild", ["-version"], { encoding: "utf8" });
  if (xcode.status !== 0) stop("Xcode svarar inte. Öppna Xcode en gång och godkänn villkoren, och kör sedan: sudo xcode-select -s /Applications/Xcode.app");
  const version = xcode.stdout.trim().replace("\n", ", ");
  console.log(version);
  status(version);
  // (Unreal compiles its shaders with Apple's Metal compiler, which Xcode 26 leaves out until it is asked for)
  const metal = () => spawnSync("xcrun", ["metal", "--version"], { encoding: "utf8" }).status === 0;
  if (!metal()) {
    const got = await run("Hämtar Apples Metal-kompilator", "xcodebuild", ["-downloadComponent", "MetalToolchain"], "metal.log");
    if (!metal()) {
      console.error(got.out.slice(-1500));
      stop("Metal-kompilatorn gick inte att hämta. Prova själv: xcodebuild -downloadComponent MetalToolchain");
    }
  }
}

const batch = path.join(engine, "Engine/Build/BatchFiles");
const cmd = win
  ? path.join(engine, "Engine/Binaries/Win64/UnrealEditor-Cmd.exe")
  : [path.join(engine, "Engine/Binaries/Mac/UnrealEditor-Cmd"), path.join(engine, "Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor")].find(existsSync);

/** The latest change to any file under these folders of unreal/. */
function changed(...folders) {
  let latest = 0;
  for (const f of folders) {
    for (const e of readdirSync(path.join(root, "unreal", f), { recursive: true })) latest = Math.max(latest, statSync(path.join(root, "unreal", f, e)).mtimeMs);
  }
  return latest;
}

async function build() {
  const made = await run("Bygger programmet (några minuter första gången)", win ? path.join(batch, "Build.bat") : path.join(batch, "Mac/Build.sh"), ["SwingworldHQEditor", platform, "Development", `-project=${project}`, "-waitmutex"], "build.log");
  return made.ok || failed(made, "Bygget misslyckades.");
}
async function content() {
  const { napTga, swardTga } = await import("./bake_nap.mjs");
  writeFileSync(path.join(logs, "T_CutNap.tga"), napTga());
  writeFileSync(path.join(logs, "T_Sward.tga"), swardTga());
  const script = path.join(root, "unreal/Scripts/build_content.py");
  const made = await run("Gör träd, gräs och material", cmd, [project, "-run=pythonscript", `-script=${script}`, "-AllowCommandletRendering", "-unattended", "-nosplash", "-nopause", "-stdout", "-FullStdOutLogOutput"], "content.log");
  if (!made.out.includes("[HQ] DONE")) return failed(made, "Innehållet blev inte klart.");
  console.log(made.out.split("\n").filter((l) => l.includes("[HQ]")).map((l) => "  " + l.slice(l.indexOf("[HQ]") + 5)).join("\n"));
  return true;
}

/** The content is in place and newer than what it is made from (its ground material is made last). */
function contentReady() {
  const last = path.join(root, "unreal/Content/SW/M_Ground.uasset");
  return existsSync(last) && statSync(last).mtimeMs > Math.max(changed("Scripts", "SourceAssets"), statSync(path.join(root, "scripts/hq/bake_nap.mjs")).mtimeMs);
}

let ok = (await build()) && (contentReady() || (await content()));
if (ok && process.argv.includes("--package")) {
  const uat = path.join(batch, win ? "RunUAT.bat" : "RunUAT.sh");
  const pack = await run("Packar HQ till ett eget program (kan ta lång tid)", uat, ["BuildCookRun", `-project=${project}`, "-noP4", `-platform=${platform}`, "-clientconfig=Shipping", "-build", "-cook", "-stage", "-pak", "-archive", `-archivedirectory=${path.join(root, "hq")}`, "-unattended"], "package.log");
  if (!pack.ok) failed(pack, "Packningen misslyckades.");
}
const version = JSON.parse(readFileSync(project, "utf8")).EngineAssociation;
const ready = () => {
  console.log(`\n✓ HQ är klart (Unreal ${version}). Välj Grafik: HQ i Rundinställningar.`);
  status("READY");
};
if (ok) ready();

if (watch) {
  // Swingworld itself, unless it is already running
  const answer = async (url) => {
    try {
      return (await fetch(url, { signal: AbortSignal.timeout(800) })).status;
    } catch {
      return 0;
    }
  };
  if ((await answer("http://127.0.0.1:8787/health")) === 0) {
    status("START Swingworld");
    const game = spawn(process.execPath, [path.join(root, "server/start.mjs"), "--open"], { cwd: root, stdio: "inherit" });
    process.on("SIGINT", () => {
      game.kill("SIGTERM");
      process.exit(0);
    });
  } else if ((await answer("http://127.0.0.1:8787/hq/status")) !== 200) {
    status("OLD-SERVER");
    console.log("\n! En äldre Swingworld-server är igång och känner inte till HQ. Stäng den, och kör sedan npm run hq igen.");
  }
  console.log("\nBygger om HQ när något under unreal/ ändras. Avsluta med ctrl+c.");
  let code = changed("Source", "Config");
  let made = changed("Scripts", "SourceAssets");
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    const [codeNow, madeNow] = [changed("Source", "Config"), changed("Scripts", "SourceAssets")];
    if (codeNow === code && madeNow === made) continue;
    const newContent = madeNow !== made || !contentReady();
    [code, made] = [codeNow, madeNow];
    ok = (await build()) && (!newContent || (await content()));
    if (ok) ready();
  }
}
