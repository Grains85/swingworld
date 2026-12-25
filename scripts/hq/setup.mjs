// npm run hq:setup    builds the Unreal project under unreal/ and makes its content
// npm run hq:package  the same, and then a program of its own under hq/ (no Unreal needed to run it)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findUnreal } from "../../server/hq.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const project = path.join(root, "unreal/SwingworldHQ.uproject");
const win = process.platform === "win32";
const platform = win ? "Win64" : "Mac";

function stop(text) {
  console.error(`\n✗ ${text}`);
  process.exit(1);
}
if (!win && process.platform !== "darwin") stop("HQ byggs på Mac eller Windows.");
const engine = findUnreal();
if (!engine) stop("Hittar inte Unreal Engine. Installera 5.9 i Epic Games Launcher, eller sätt UE_ROOT till mappen (t.ex. /Users/Shared/Epic Games/UE_5.9).");
console.log(`Unreal: ${engine}`);
if (!win) {
  const xcode = spawnSync("xcodebuild", ["-version"], { encoding: "utf8" });
  if (xcode.status !== 0) stop("Xcode svarar inte. Öppna Xcode en gång och godkänn villkoren, och kör sedan: sudo xcode-select -s /Applications/Xcode.app");
  console.log(xcode.stdout.trim().replace("\n", ", "));
  // (Unreal compiles its shaders with Apple's Metal compiler, which Xcode 26 leaves out until it is asked for)
  const metal = spawnSync("xcrun", ["metal", "--version"], { encoding: "utf8" });
  if (metal.status !== 0) stop("Apples Metal-kompilator saknas. Kör: xcodebuild -downloadComponent MetalToolchain   och sedan npm run hq:setup igen.");
}

const logs = path.join(root, "unreal/Saved/Setup");
mkdirSync(logs, { recursive: true });

function run(title, command, args, log) {
  console.log(`\n▶ ${title}`);
  // (a .bat goes through the shell on Windows, so everything with a space in it is quoted)
  const bat = win && command.endsWith(".bat");
  const quoted = (s) => (/[\s=]/.test(s) ? `"${s}"` : s);
  const r = bat
    ? spawnSync([command, ...args].map(quoted).join(" "), { cwd: root, shell: true, encoding: "utf8", maxBuffer: 1 << 29 })
    : spawnSync(command, args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 29 });
  const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
  const file = path.join(logs, log);
  writeFileSync(file, out);
  return { ok: r.status === 0, out, file, why: r.error?.message };
}
function fail(r, what) {
  const lines = r.out.split("\n").filter((l) => /error|exception|traceback|\[HQ\]/i.test(l) && !/0 error/i.test(l));
  console.error(lines.slice(0, 40).join("\n") || r.why || r.out.slice(-3000));
  stop(`${what} Hela loggen: ${path.relative(root, r.file)}`);
}

const batch = path.join(engine, "Engine/Build/BatchFiles");
const build = run("Bygger programmet (några minuter första gången)", win ? path.join(batch, "Build.bat") : path.join(batch, "Mac/Build.sh"), ["SwingworldHQEditor", platform, "Development", `-project=${project}`, "-waitmutex"], "build.log");
if (!build.ok) fail(build, "Bygget misslyckades.");

const cmd = win
  ? path.join(engine, "Engine/Binaries/Win64/UnrealEditor-Cmd.exe")
  : [path.join(engine, "Engine/Binaries/Mac/UnrealEditor-Cmd"), path.join(engine, "Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor")].find(existsSync);
const script = path.join(root, "unreal/Scripts/build_content.py");
const content = run("Gör träd, gräs och material", cmd, [project, "-run=pythonscript", `-script=${script}`, "-unattended", "-nosplash", "-nopause", "-stdout", "-FullStdOutLogOutput"], "content.log");
if (!content.out.includes("[HQ] DONE")) fail(content, "Innehållet blev inte klart.");
console.log(content.out.split("\n").filter((l) => l.includes("[HQ]")).map((l) => "  " + l.slice(l.indexOf("[HQ]") + 5)).join("\n"));

if (process.argv.includes("--package")) {
  const uat = win ? path.join(batch, "RunUAT.bat") : path.join(batch, "RunUAT.sh");
  const pack = run("Packar HQ till ett eget program (kan ta lång tid)", uat, ["BuildCookRun", `-project=${project}`, "-noP4", `-platform=${platform}`, "-clientconfig=Shipping", "-build", "-cook", "-stage", "-pak", "-archive", `-archivedirectory=${path.join(root, "hq")}`, "-unattended"], "package.log");
  if (!pack.ok) fail(pack, "Packningen misslyckades.");
}
const version = JSON.parse(readFileSync(project, "utf8")).EngineAssociation;
console.log(`\n✓ HQ är klart (Unreal ${version}). Starta Swingworld och välj Grafik: HQ i Rundinställningar.`);
