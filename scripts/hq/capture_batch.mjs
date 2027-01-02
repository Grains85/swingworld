// Single-editor-start Unreal HQ capture & [HQ_AUDIT] runner (uses fresh local port 18789, never touches 5173/8787).
// Usage: node --experimental-strip-types scripts/hq/capture_batch.mjs --out=/tmp/swi163_shots --preset=ar1_host
import { SKY_TEE_CAMERA } from "../../src/modes/fantasy/course/skyIslands.ts";
import { createServer } from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { checkTargets, materialFailure } from "./capture_check.mjs";
import { captureShutdown } from "./stop_capture.mjs";

registerHooks({
  resolve(id, ctx, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, ctx);
  },
});

const { acceptHqSocket } = await import("../../server/hqSocket.ts");
const { buildHqHole } = await import("../../src/modes/fantasy/course/hq/hqHole.ts");
const { CourseField } = await import("../../src/modes/fantasy/course/courseTerrain.ts");

const useGameBall = process.argv.includes("--game-ball");
const { fitGolfBallToView } = await import("../../src/modes/shared/golfBallMesh.ts");
const THREE = await import("three");
const PORT = 18789;
// The editor and Node resolve relative paths from different directories.
const outDir = path.resolve(process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "/tmp/swi163_shots");
const preset = process.argv.find((a) => a.startsWith("--preset="))?.split("=")[1] ?? "ar1_host";
const resW = process.argv.find((a) => a.startsWith("--width="))?.split("=")[1] ?? "1280";
const resH = process.argv.find((a) => a.startsWith("--height="))?.split("=")[1] ?? "720";
const execCmds = (process.argv.find(a => a.startsWith("--exec=")) || "").slice(7);
const warmMs = Number(process.argv.find((a) => a.startsWith("--warm="))?.split("=")[1] ?? "0");
// Exact bytes from the running game (getMode().hqHole()). Standalone
// CourseField jobs have no renderer and use approximate surface maps.
const packetDir = process.argv.find(a => a.startsWith("--packet-dir="))?.slice(13);
const gamePacket = process.argv.find(a => a.startsWith("--game-packet="))?.slice(14);
// First use of a local assembly can compile several million triangles.
// Only extend scene loading, never the focused sampling or warm-up window.
// Cold seasonal batches also build the cliff and rock collections on Mac.
const sceneTimeout = process.argv.includes("--compile-assets") ? (packetDir ? 1200000 : 480000) : 60000;
const doProfile = process.argv.includes("--profile");
const settings = execCmds.split(",").filter(Boolean).map(cmd => cmd.trim().split(/\s+/)[0] + " =");
// For profiling, pass --sample-ms=7000 --width=1920 --height=1080 and a fresh output directory.
const sampleMs = Number(process.argv.find(a => a.startsWith("--sample-ms="))?.slice(12) ?? 0);
if (!Number.isSafeInteger(sampleMs) || sampleMs < 0) throw new Error("Invalid sample duration");
let samples = null;
mkdirSync(outDir, { recursive: true });

const sun = { x: 0.5, y: 0.6, z: 0.4 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const COURSE_MAP = {
  "autumn-ridge": ["realCourses/autumnRidge", "AUTUMN_RIDGE_HOLES"],
  "cliff-coast": ["realCourses/cliffCoast", "CLIFF_COAST_HOLES"],
  "old-heath": ["realCourses/oldHeath", "OLD_HEATH_HOLES"],
  "dino-safari": ["realCourses/dinoSafari", "DINO_SAFARI_HOLES"],
  "pirate-island": ["realCourses/pirateIsland", "PIRATE_ISLAND_HOLES"],
  "magic-golf": ["realCourses/magicGolf", "MAGIC_GOLF_HOLES"],
  "block-kingdom": ["realCourses/blockKingdom", "BLOCK_KINGDOM_HOLES"],
  "block-valley": ["realCourses/blockValley", "BLOCK_VALLEY_HOLES"],
  "candy-land": ["realCourses/candyLand", "CANDY_LAND_HOLES"],
  "giant-garden": ["realCourses/giantGarden", "GIANT_GARDEN_HOLES"],
  "horse-golf": ["realCourses/horseGolf", "HORSE_GOLF_HOLES"],
  "robot-golf": ["realCourses/robotGolf", "ROBOT_GOLF_HOLES"],
  "space-hop": ["realCourses/spaceHop", "SPACE_HOP_HOLES"],
  "zombie-garden": ["realCourses/zombieGarden", "ZOMBIE_GARDEN_HOLES"],
};

function makeViews(field, head) {
  const yTee = (head.tees ?? []).find((t) => t.id === "yellow");
  const tx = yTee ? yTee.x : head.tee[0], ty = yTee ? yTee.y : head.tee[1], tz = yTee ? yTee.z : head.tee[2];
  const gx = head.pin[0], gy = head.pin[1], gz = head.pin[2];
  const hd = Math.hypot(gx - tx, gz - tz);
  const fx = (gx - tx) / Math.max(1e-4, hd), fz = (gz - tz) / Math.max(1e-4, hd);
  const rx = -fz, rz = fx;
  const pt = (along, lat, hAbove) => {
    const x = tx + fx * along + rx * lat;
    const z = tz + fz * along + rz * lat;
    const y = Math.max(field.sampleHeight(x, z), head.waterLevel + 0.5) + hAbove;
    return [x, y, z];
  };
  const clPt = (frac, hAbove) => {
    const ss = field.samples;
    const p = ss[Math.max(0, Math.min(ss.length - 1, Math.round(frac * (ss.length - 1))))];
    const y = Math.max(field.sampleHeight(p.x, p.z), head.waterLevel + 0.5) + hAbove;
    return [p.x, y, p.z];
  };
  const teeCam = field.hole.skyIslands ? pt(-SKY_TEE_CAMERA.back,0,SKY_TEE_CAMERA.up) : pt(-6.5, 0, 2.3);
  const teeLook = clPt(Math.min(0.45, 95 / Math.max(100, hd)), 1.5);
  // A raised deck can end before the benchmark camera, putting its eye
  // under the tee. Match the game's ball-relative sightline in that case.
  if (field.hole.skyIslands) {
    teeCam[1] = ty + SKY_TEE_CAMERA.up;
    teeLook[1] = teeCam[1] - Math.hypot(teeLook[0]-teeCam[0],teeLook[2]-teeCam[2])*Math.tan(Math.atan2(SKY_TEE_CAMERA.up,SKY_TEE_CAMERA.back)-.285);
  } else if (teeCam[1] <= ty) {
    teeCam[1] = ty + 2.3;
    const pitch = Math.atan2(teeCam[1] - ty, 6.5) - 0.285;
    teeLook[1] = teeCam[1] - Math.hypot(teeLook[0] - teeCam[0], teeLook[2] - teeCam[2]) * Math.tan(pitch);
  }
  return [
    // Follow the selected forward tee used by this camera. The packet's
    // nominal tee can be over 100 m behind it. Keep the physical radius.
    { name: "tee", ball: yTee ? [tx, ty + 0.02135 + 0.004, tz] : head.tee, cam: teeCam, look: teeLook, fov: 56 },
    ...(field.hole.skyIslands ? [{ name: "skyline", cam: [128, 117, 35], look: [-12, 45, -158], fov: 66 }] : []),
    ...(field.hole.skyIslands && field.hole.holeNumber === 1 ? [
      { name:"shelf", cam:[45,84,-66], look:[-30,42,-143], fov:76 },
      { name:"underside", cam:[45,37,-66], look:[-30,42,-143], fov:76 },
    ] : []),
    { name: "fly1",  cam: clPt(0.25, 16),            look: clPt(0.60, 2.0),       fov: 56 },
    { name: "fly2",  cam: clPt(0.52, 14),            look: clPt(0.86, 2.0),       fov: 56 },
    { name: "fly3",  cam: clPt(0.76, 12),            look: clPt(1.00, 1.5),       fov: 56 },
    { name: "green", cam: clPt(Math.max(0.55, 1 - 46 / Math.max(100, hd)), 7.0), look: clPt(1.00, 1.2), fov: 56 },
  ];
}

const jobsArg = process.argv.find((a) => a.startsWith("--jobs="))?.slice(7) ?? "";
const warmupArg = Number(process.argv.find((a) => a.startsWith("--warmup="))?.split("=")[1] ?? "0");
const jobs = [];
if (jobsArg) {
  for (const spec of jobsArg.split(";").filter(Boolean)) {
    const [course, holeStr, style, viewsStr] = spec.split(":");
    jobs.push({ course, holeNum: Number(holeStr), style, views: (viewsStr || "tee,fly2,green").split(","), ...(warmupArg ? { warmupMs: warmupArg } : {}) });
  }
} else if (preset === "part_bc_verify") {
  for (const style of ["host", "sommar", "block", "tecknat"]) {
    jobs.push({ course: "autumn-ridge", holeNum: 1, style, views: ["tee"] });
  }
  jobs.push({ course: "autumn-ridge", holeNum: 2, style: "host", views: ["tee", "fly2"] });
  for (const c of ["candy-land", "giant-garden", "magic-golf", "zombie-garden", "pirate-island"]) {
    jobs.push({ course: c, holeNum: 1, style: "sommar", views: ["tee", "fly2", "green"] });
  }
} else if (preset === "p1_verify") {
  for (const c of ["giant-garden", "candy-land", "zombie-garden", "pirate-island"]) {
    jobs.push({ course: c, holeNum: 1, style: "sommar", views: ["tee", "fly2", "green"] });
  }
} else if (preset === "all14_part5") {
  // All 14 courses x 3 holes (H1 + 2 more holes, whole hole incl. fly2 + AR H2/H11 tee-lip verification + Kids mode Tecknat views!)
  jobs.push({ course: "autumn-ridge", holeNum: 1, style: "host", views: ["tee", "fly2", "green"] });
  jobs.push({ course: "autumn-ridge", holeNum: 2, style: "host", views: ["tee", "fly2", "green"] });
  jobs.push({ course: "autumn-ridge", holeNum: 11, style: "host", views: ["tee", "fly2", "green"] });
  for (const course of Object.keys(COURSE_MAP)) {
    if (course === "autumn-ridge") continue;
    const style = (course === "block-kingdom" || course === "block-valley") ? "block" : "sommar";
    jobs.push({ course, holeNum: 1, style, views: ["tee", "fly2", "green"] });
    jobs.push({ course, holeNum: 6, style, views: ["tee", "fly2"] });
    jobs.push({ course, holeNum: 12, style, views: ["tee", "fly2"] });
  }
  // Kids Mode Tecknat views across 4 signature themed courses
  for (const kc of ["magic-golf", "candy-land", "dino-safari", "horse-golf"]) {
    jobs.push({ course: kc, holeNum: 1, style: "tecknat", views: ["tee", "fly2"] });
  }
} else if (preset === "all14_h1") {
  for (const style of ["host", "sommar", "block", "tecknat"]) {
    jobs.push({ course: "autumn-ridge", holeNum: 1, style, views: ["tee"] });
  }
  for (const c of Object.keys(COURSE_MAP)) {
    if (c === "autumn-ridge") continue;
    const style = (c === "block-kingdom" || c === "block-valley") ? "block" : "sommar";
    jobs.push({ course: c, holeNum: 1, style, views: ["tee"] });
  }
} else if (preset === "fps_warmup") {
  for (const style of ["host", "sommar", "block", "tecknat"]) {
    jobs.push({ course: "autumn-ridge", holeNum: 1, style, views: ["tee", "tee", "tee"], warmupMs: 10000 });
  }
  for (const c of ["magic-golf", "zombie-garden", "pirate-island"]) {
    jobs.push({ course: c, holeNum: 1, style: "sommar", views: ["tee", "tee", "tee"], warmupMs: 10000 });
  }
} else if (preset === "fps_bench") {
  for (const style of ["host", "sommar", "block", "tecknat"]) {
    jobs.push({ course: "autumn-ridge", holeNum: 1, style, views: ["tee"] });
  }
  jobs.push({ course: "block-valley", holeNum: 1, style: "block", views: ["tee"] });
  jobs.push({ course: "magic-golf", holeNum: 1, style: "sommar", views: ["tee"] });
} else if (preset === "v55_verify") {
  jobs.push({ course: "autumn-ridge", holeNum: 1, style: "host", views: true });
  for (const style of ["sommar", "block", "tecknat"]) {
    jobs.push({ course: "autumn-ridge", holeNum: 1, style, views: ["tee", "fly2", "green"] });
  }
  for (const [course, style] of [["robot-golf","sommar"],["space-hop","sommar"],["magic-golf","sommar"],["block-valley","block"],["candy-land","sommar"]]) {
    jobs.push({ course, holeNum: 1, style, views: ["tee", "green"] });
  }
} else if (preset === "v5_styles") {
  jobs.push({ course: "autumn-ridge", holeNum: 1, style: "host", views: true });
  for (const style of ["sommar", "block", "tecknat"]) {
    jobs.push({ course: "autumn-ridge", holeNum: 1, style, views: ["tee", "fly2", "green"] });
  }
  jobs.push({ course: "cliff-coast", holeNum: 1, style: "sommar", views: ["tee", "green"] });
  jobs.push({ course: "old-heath", holeNum: 1, style: "sommar", views: ["tee", "green"] });
} else if (preset === "v4_check") {
  jobs.push({ course: "autumn-ridge", holeNum: 1, style: "host", views: true });
  for (const [course, style] of [["robot-golf","sommar"],["space-hop","sommar"],["candy-land","sommar"],["dino-safari","sommar"],["magic-golf","sommar"],["block-valley","block"]]) {
    jobs.push({ course, holeNum: 1, style, views: ["tee", "green"] });
  }
} else if (preset === "ar1_host") {
  jobs.push({ course: "autumn-ridge", holeNum: 1, style: "host", views: true });
} else if (preset === "ar1_styles") {
  for (const style of ["sommar", "block", "tecknat"]) {
    jobs.push({ course: "autumn-ridge", holeNum: 1, style, views: ["tee", "fly2", "green"] });
  }
} else if (preset === "styles_and_courses") {
  for (const style of ["sommar", "block", "tecknat"]) {
    jobs.push({ course: "autumn-ridge", holeNum: 1, style, views: ["tee", "fly2", "green"] });
  }
  for (const course of Object.keys(COURSE_MAP)) {
    if (course === "autumn-ridge") continue;
    const style = (course === "block-kingdom" || course === "block-valley") ? "block" : "sommar";
    jobs.push({ course, holeNum: 1, style, views: ["tee", "green"] });
  }
}

let currentPacket = null;
let viewSock = null;
let waitShownResolve = null;
let waitConnectResolve = null;

if (sampleMs) checkTargets(jobs, outDir);
let invalidMaterial;
// Renderer startup overrides affect the entire process. Reject mixed jobs
// before opening the bridge or launching the editor.
const ridgeDepth = process.argv.includes("--ridge-depth");
if (!ridgeDepth && (process.argv.includes("--ridge-side") || process.argv.includes("--ridge-light-only"))) {
  throw new Error("Ridge comparison flags require --ridge-depth");
}
if (ridgeDepth && (!gamePacket || jobs.length !== 1 || jobs[0].course !== "autumn-ridge" ||
    jobs[0].holeNum !== 1 || jobs[0].style !== "sommar")) {
  throw new Error("Ridge depth requires a single Autumn Ridge 1 summer game packet");
}

if (packetDir && (gamePacket || jobs.some(j => !Object.hasOwn(COURSE_MAP,j.course) ||
    !["sommar","host","block","tecknat"].includes(j.style) || !Number.isInteger(j.holeNum) || j.holeNum < 1 || j.holeNum > 18))) {
  throw new Error("Expected a known course, hole 1–18 and a supported style");
}
const server = createServer((req, res) => {
  if (req.url?.startsWith("/hq/hole") && currentPacket) {
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": currentPacket.length });
    res.end(currentPacket);
    return;
  }
  res.writeHead(404);
  res.end();
});

server.on("upgrade", (req, stream, head) => {
  const sock = acceptHqSocket(req, stream, head, {
    onMessage: (text) => {
      try {
        const msg = JSON.parse(text);
        if (msg.type === "shown" && waitShownResolve) {
          const r = waitShownResolve;
          waitShownResolve = null;
          r(msg);
        }
      } catch {}
    },
    onClose: () => {},
  });
  if (sock) {
    viewSock = sock;
    if (waitConnectResolve) {
      const r = waitConnectResolve;
      waitConnectResolve = null;
      r();
    }
  }
});

await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const audits = [];
const ueBin = "/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor";
const uproj = path.resolve("unreal/SwingworldHQ.uproject");
// Pre-flight guard: abort if any other UnrealEditor process is already alive (never pkill by name!)
try {
  const pids = execFileSync("pgrep", ["-x", "UnrealEditor"], { encoding: "utf8" }).trim();
  if (pids) {
    console.error("ABORT: Another UnrealEditor process is already running (PIDs: " + pids.split(String.fromCharCode(10)).join(", ") + "). Refusing to launch a second instance.");
    process.exit(1);
  }
} catch {}

const child = spawn(ueBin, [
  uproj, "-game", "-DisablePython",
  ...(process.argv.includes("--studio") ? ["-HqStudio"] : []),
  ...(process.argv.includes("--ridge-pines") ? ["-RidgePines"] : []),
  ...(process.argv.includes("--ridge-edge") ? ["-RidgeEdge"] : []),
  ...(process.argv.includes("--ridge-key") ? ["-RidgeKey"] : []),
  ...(process.argv.includes("--ridge-sprays") ? ["-RidgeSprays"] : []),
  ...(process.argv.includes("--selective") ? ["-RidgeSelective"] : []),
  ...(process.argv.includes("--canopy-cache") ? ["-RidgeCanopyCache"] : []),
  ...(process.argv.includes("--ridge-crowns") ? ["-RidgeCrowns"] : []),
  ...(ridgeDepth ? [
    "-RidgeDepth",
    "-ini:Engine:[/Script/Engine.RendererSettings]:r.GenerateMeshDistanceFields=True,[/Script/Engine.RendererSettings]:r.DynamicGlobalIlluminationMethod=1,[/Script/Engine.RendererSettings]:r.ReflectionMethod=1",
    ...(process.argv.includes("--ridge-side") ? ["-RidgeSide"] : []),
    ...(process.argv.includes("--ridge-light-only") ? ["-RidgeLightOnly"] : []),
  ] : []),
  ...(process.argv.includes("--tree-test") ? ["-HqTreeProbe"] : []),
  ...(process.argv.includes("--bank-beds") ? ["-HqBankBeds"] : []),
  ...(process.argv.includes("--bank") ? ["-HqBank"] : []),
  ...(process.argv.includes("--needle-key") ? ["-HqNeedleKey"] : []),
  ...(process.argv.includes("--needle-grey") ? ["-HqNeedleGrey"] : []),
  ...(process.argv.includes("--trace-leaves") ? ["-HqTraceLeaves"] : []), ...(process.argv.includes("--crown-light") ? ["-HqCrownLight"] : []), ...(process.argv.includes("--terrain-chunks") ? ["-HqTerrainChunks"] : []), ...(process.argv.includes("--mirror-pond") ? ["-HqMirrorPond"] : []), ...(process.argv.includes("--trace-stems") ? ["-HqTraceStems"] : []), ...(sampleMs ? ["-ForceRes", "-HqFrameTimings"] : []), "-ResX=" + resW, "-ResY=" + resH, "-WINDOWED", "-WinX=40", "-WinY=40",
  `-HqPort=${PORT}`, ...(execCmds ? [`-ExecCmds=${execCmds}`] : []), ...(doProfile ? ["-HqProfile", "-HqShot=" + path.resolve(outDir, "profile.png")] : []), "-nosplash", "-Unattended", "-NoSound", "-stdout", "-FullStdOutLogOutput"
], { stdio: ["ignore", "pipe", "pipe"] });

const shutdown = captureShutdown(child, () => viewSock);
let stopping;
function abortCapture(code) {
  stopping ??= shutdown().then(() => process.exit(code));
}
process.on("SIGINT", () => abortCapture(130));
process.on("SIGTERM", () => abortCapture(143));
process.on("uncaughtException", (err) => { console.error(err); abortCapture(1); });
process.on("unhandledRejection", (err) => { console.error(err); abortCapture(1); });

let probe, cuts = 0;
const makeReader = () => {
  let partial = "";
  return (d) => {
    const s = d.toString("utf8");
    const lines = (partial + s).split(/\r?\n/);
    partial = lines.pop();
    for (const line of lines) {
      if (line.includes("[HQ_STAND] probe=")) probe = line.split("probe=")[1].split(",").map(Number);
      if (line.includes("[HQ_STAND] tree-cut")) cuts++;
      if (sampleMs && !invalidMaterial && materialFailure(line)) invalidMaterial = line.trim();
      if (samples && line.includes("[HQ_TIMING]")) {
        const match = line.match(/wall=([\d.]+) gpu=([\d.]+) game=([\d.]+) render=([\d.]+) focus=([01])(?: scale=([0-9]+))?/);
        if (match) samples.push(match.slice(1, match[6] ? 7 : 6).map(Number));
      }
      if (line.includes("[HQ_MAT_PARAMS]")) { console.log(line.slice(line.indexOf("[HQ_MAT_PARAMS]"))); }
      if (doProfile && (line.includes("ms ") || line.includes("ProfileGPU") || line.includes("Total Time"))) console.log("[GPU] " + line.trim());
      if (line.includes("[SEASON]") || line.includes("[RidgeCrown]") || line.includes("[HQ_LEAF]") || settings.some(name => line.includes(name)) || line.includes("[HQ_TURF]") || line.includes("[HQ_CLIFF]") || line.includes("[HQ_BLOCK_BURST]") || line.includes("[HQ_BLOCK_ARRIVAL]") || line.includes("[HQ_COLLECTION]") || line.includes("[HQ_STAND]") ||
          line.includes("missing usage flag") || line.includes("Failed to compile Material") || line.includes("Command not recognized")) {
        console.log(line.trim());
      }
      if (line.includes("[HQ_FPS]")) { console.log(line.slice(line.indexOf("[HQ_FPS]"))); }
      if (line.includes("[HQ_AUDIT]")) {
        const idx = line.indexOf("[HQ_AUDIT]");
        const jsonStr = line.slice(idx + 10).trim();
        audits.push(jsonStr);
        console.log("AUDIT:", jsonStr);
      }
    }
  };
};
child.stdout.on("data", makeReader());
child.stderr.on("data", makeReader());

const connected = new Promise((res, rej) => {
  if (viewSock) return res();
  waitConnectResolve = res;
  setTimeout(() => rej(new Error("Timed out waiting for Unreal WS connect")), 90000).unref();
});

try {
  await connected;
  console.log("Unreal connected on port", PORT);

  for (const job of jobs) {
    const sky = job.course === "wind-gate";
    const [file, expName] = sky ? ["skyIslands", "SKY_HOLES"] : COURSE_MAP[job.course];
    const holes = (await import(`../../src/modes/fantasy/course/${file}.ts`))[expName];
    const hole = holes.find((h) => h.holeNumber === job.holeNum);
    const variant = {host:"autumn", sommar:"summer", tecknat:"cartoon", block:"block"}[job.style];
    const packetPath = packetDir ? path.join(packetDir, job.course + (job.holeNum === 1 ? "" : "-h" + job.holeNum) + "-" + variant + ".bin") : gamePacket;
    const field = new CourseField(hole, sky ? "magic-golf" : job.course, packetDir && ["host","sommar"].includes(job.style) ? "studio" : false);
    let key = `${job.course}/${job.holeNum}/${job.style}`;
    const pkt = packetPath ? readFileSync(packetPath) : buildHqHole(field, key, {
      autumn: job.style === "host",
      block: job.style === "block",
      cartoon: job.style === "tecknat",
      timeOfDay: "day",
      sun,
      surfaceRes: 1024,
    });
    currentPacket = Buffer.from(pkt);
    const len = currentPacket.readUInt32LE(4);
    const head = JSON.parse(currentPacket.subarray(8, 8 + len).toString("utf8"));
    if (packetPath) {
      if ((!packetDir && jobs.length !== 1) || head.course !== job.course || head.hole !== job.holeNum ||
          !!head.autumn !== (job.style === "host") || !!head.block !== (job.style === "block") ||
          !!head.cartoon !== (job.style === "tecknat") || !head.key) {
        throw new Error("Game packet must match a single capture job: " + key);
      }
      key = head.key;
      console.log("Using game packet", key, head.surface.res);
    }

    const shownP = new Promise((res, rej) => {
      waitShownResolve = res;
      setTimeout(() => rej(new Error(`Timed out waiting for shown: ${key}`)), sceneTimeout).unref();
    });
    probe = undefined; cuts = 0;
    viewSock.send(JSON.stringify({ type: "hole", key }));
    await shownP;
    console.log("Hole shown:", key);
    // Job presets and --warmup specify a per-hole delay. Keep --warm as the default.
    const delay = job.warmupMs ?? warmMs;
    if (delay > 0) {
      console.log("Warming " + delay + "ms...");
      await sleep(delay);
    }
    await sleep(2200);

    if (job.views) {
      const allViews = makeViews(field, head);
      if (job.course === "autumn-ridge" && job.holeNum === 1 && Array.isArray(job.views)) {
        // A lateral traverse, looking at the same two boulders through the grass LOD transition.
        // Diagnostic only. The scored gameplay views retain their original cameras.
        for (let index = 0; index <= 8; ++index) {
          if (!job.views.includes("meadow" + index)) continue;
          const x = -32 - index * 6, z = -432;
          const y = Math.max(field.sampleHeight(x, z), head.waterLevel + 0.5) + 4.5;
          allViews.push({ name: "meadow" + index, cam: [x, y, z],
            look: [-87, field.sampleHeight(-87, -451) + 0.6, -451], fov: 56 });
        }
        // Independent views of the reflection from the bank and over the water.
        allViews.push(
          { name: "bank", cam: [14, 4.2, -124], look: [37, 0.3, -175], fov: 66 },
          { name: "overpond", cam: [72, 18, -139], look: [0, -0.8, -153], fov: 66 }
        );
        for (const [name, x, z] of [["roughball", -85.65, -428.50], ["bunkerball", 34.87, -449.55], ["sandtoe", -15.29727, -560.11814]]) {
          if (name === "sandtoe" && field.sampleSurface(x, z) !== "bunker")
            throw Error("Reference cut no longer sits inside sand");
          const y = field.sampleHeight(x, z);
          allViews.push({ name, ball: [x, y + 0.02135, z], cam: [x + 1.6, y + 0.55, z + 1.9], look: [x, y + 0.02, z], fov: 40 });
        }
      }
      // A repeatable moving-camera load test, separate from the scored fixed views.
      if (sampleMs && job.views?.includes("flight")) {
        const tee = allViews.find(v => v.name === "tee");
        allViews.push({...tee, name:"flight"});
      }
      if (sampleMs && Array.isArray(job.views) && job.views.some(name => !allViews.some(v => v.name === name))) {
        throw new Error("Unknown benchmark view for " + key);
      }
      const views = Array.isArray(job.views) ? allViews.filter((v) => job.views.includes(v.name)) : allViews;
      let t = 1.0;
      for (const v of views) {
        const outFile = path.join(outDir, `${job.course}_h${job.holeNum}_${job.style}_${v.name}.png`);
        // Preserve the actual aim, tee, FOV and ball placement exported by the game.
        const live = process.argv.includes("--game-tee") && v.name === "tee";
        if (live) {
          if (!packetPath) throw new Error("--game-tee requires a game packet");
          const pose = JSON.parse(readFileSync(packetPath + ".json", "utf8"));
          const vector = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
          if (pose.key !== key || ![pose.ball,pose.cam,pose.look].every(vector) ||
              !(Number.isFinite(pose.fov) && pose.fov > 0 && pose.fov < 180 && pose.ballR > 0 && Number.isFinite(pose.ballR)))
            throw new Error("Missing or mismatched gameplay pose for " + key);
          Object.assign(v, {ball:pose.ball, cam:pose.cam, look:pose.look, fov:pose.fov, ballR:pose.ballR});
        }
        const ball = [...(v.ball ?? head.tee)];
        let ballR = live ? v.ballR : 0.02135;
        if (!live && useGameBall && v.name === "tee") {
          const eye = new THREE.PerspectiveCamera(v.fov, resW / resH);
          eye.position.fromArray(v.cam);
          // The live packet includes elevated decks and the selected tee.
          // A standalone field may be tens of metres below the real surface.
          const ground = (head.tees ?? []).find(t => t.id === "yellow")?.y ?? head.tee[1];
          const at = new THREE.Vector3(ball[0], ground + 0.15, ball[2]);
          ballR = fitGolfBallToView(new THREE.Mesh(), eye, at, Number(resH));
          ball[1] = ground + ballR + 0.004;
        }
        const arrival = process.argv.includes("--arrival") && head.block && v.name === "tee";
        const frame = {
          blockArrival: arrival,
          ...(live ? { aimHeading: Math.atan2(v.look[0] - v.cam[0], v.cam[2] - v.look[2]) } : {}),
          type: "frame",
          t: (t += 1.0),
          ball, ballR,
          flying: false,
          cam: v.cam,
          look: v.look,
          fov: v.fov,
          title: "",
          info: "",
          shot: "",
          callout: "",
          toPin: Math.hypot(head.pin[0] - (v.ball ?? head.tee)[0], head.pin[2] - (v.ball ?? head.tee)[2]),
        };
        viewSock.send(JSON.stringify(frame));
        if (process.argv.includes("--tree-test") && head.block && v.name === "tee") {
          if (!probe) throw new Error("Missing tree probe");
          const [x,y,z,h] = probe;
          const look = [x,y+h*.4,z];
          const cam = [x+3,y+h*.44,z+Math.max(14,h*1.35)];
          const send = (offset, height, flying) => viewSock.send(JSON.stringify({
            ...frame, cam, look, t: t+=.04, flying, ball: [x,y+h*height,z+offset],
          }));
          const snap = async name => {
            if (process.argv.includes("--tree-timing") || process.argv.includes("--tree-timing="+job.course)) { await sleep(1500); return; }
            await sleep(1450);
            viewSock.send(JSON.stringify({type:"screenshot",file:outFile.replace(/\.png$/, "_"+name+".png")}));
            await sleep(800);
          };
          send(8,.22,false);
          await snap("before");
          for (const [pass,height] of [.22,.22,.71,.22].entries()) {
            send(8,height,false);
            await sleep(100);
            const prior = cuts;
            if (sampleMs) samples = [];
            const action = process.argv.includes("--tree-action");
            if (action && sampleMs) throw new Error("Run --tree-action separately from --sample-ms");
            for (let i=0;i<10;i++) {
              send(8-1.6*i,height,true);
              await sleep(40);
              // Readback stalls must never enter a timing sample.
              if (action && pass!==1 && i===(pass===3 ? 6 : 8)) {
                const label = ["trunk","repeat","crown","verify"][pass];
                viewSock.send(JSON.stringify({type:"screenshot",file:outFile.replace(/\.png$/, "_"+label+"Burst.png")}));
              }
            }
            send(-8,height,false);
            if (sampleMs) {
              await sleep(900);
              const times=samples;
              samples=null;
              if (!times.length) throw new Error("Missing impact timings");
              console.log("IMPACT_TIMING",job.course,height,prior,times.length,times.every(r=>r[4]===1),Math.max(...times.map(r=>r[0])));
              writeFileSync(outFile.replace(/\.png$/, "_"+height+"_"+prior+".timing"), JSON.stringify(times));
            }
            await snap(["trunk","repeat","crown","verify"][pass]);
            if (prior===0 && cuts===0) throw new Error("No tree cut");
            if (height===.71 && cuts===prior) throw new Error("Missing crown cut");
            if (height===.22 && prior && cuts!==prior) throw new Error("Empty tunnel triggered another impact");
          }
          viewSock.send(JSON.stringify({...frame,t:++t}));
        }
        if (process.argv.includes("--impact-test") && v.name === "tee") {
          // A repeatable synthetic contact, with duplicate delivery as on the live socket.
          const aim = new THREE.Vector3().fromArray(v.look).sub(new THREE.Vector3().fromArray(v.cam));
          aim.y = 0;
          aim.normalize();
          const eye = new THREE.Vector3().fromArray(ball).addScaledVector(aim, -17);
          eye.y += 8.5;
          const test = { ...frame, flying: true, cam: eye.toArray(), look: ball };
          viewSock.send(JSON.stringify({ ...test, t: ++t }));
          await sleep(1800);
          const blockBurst = { id: 1, at: ball, speed: 40, kind: "turf" };
          for (let i=0; i<3; i++) {
            viewSock.send(JSON.stringify({ ...test, blockBurst, t: ++t }));
            await sleep(35);
          }
          await sleep(240);
          viewSock.send(JSON.stringify({ type: "screenshot", file: outFile.replace(/\.png$/, "_impact.png") }));
          await sleep(1500);
          viewSock.send(JSON.stringify({ ...frame, t: ++t }));
        }
        if (arrival) {
          // Take intro evidence separately. Screenshot readback must never
          // fall inside the steady-state timing interval.
          const entry = performance.now();
          const interrupt = process.argv.includes("--interrupt-arrival");
          for (const ms of [500, 1120, 1700, 2250, 2850]) {
            if (interrupt && ms === 1120) {
              await sleep(Math.max(0, entry + 900 - performance.now()));
              viewSock.send(JSON.stringify({ ...frame, flying: true, blockArrival: false, t: ++t }));
            }
            await sleep(Math.max(0, entry + ms - performance.now()));
            const file = outFile.replace(/\.png$/, "_arrival_" + ms + ".png");
            viewSock.send(JSON.stringify({ type: "screenshot", file }));
          }
          await sleep(600);
        }
        await sleep(sampleMs ? 2500 : 600);
        let rows;
        if (sampleMs) {
          if (invalidMaterial) throw new Error("Invalid benchmark material: " + invalidMaterial);
          if (existsSync(outFile)) throw new Error("Benchmark needs fresh output: " + outFile);
          samples = [];
          if (v.name === "flight") {
            // Fly a synthetic drive from the selected deck. Real game packet,
            // camera updates and renderer, independent of launch-monitor input.
            const origin = [...ball];
            const end = allViews.find(v => v.name === "fly2").cam;
            const start = performance.now();
            let elapsed;
            do {
              elapsed = Math.min(sampleMs, performance.now() - start);
              const f = elapsed / sampleMs;
              const p = origin.map((x,i) => x + (end[i] - x) * f);
              p[1] += 28 * 4 * f * (1 - f);
              const cam = p.map((x,i) => x + v.cam[i] - origin[i]);
              const look = p.map((x,i) => x + (end[i] - origin[i]) * 0.045);
              viewSock.send(JSON.stringify({type:"frame",t:t + elapsed / 1000,ball:p,ballR,
                flying:true,cam,look,fov:v.fov,title:"",info:"",shot:"",callout:"",toPin:Math.hypot(head.pin[0]-p[0],head.pin[2]-p[2])}));
              Object.assign(v,{lastCam:cam,lastLook:look,lastBall:p});
              await sleep(16);
            } while (elapsed < sampleMs);
            t += sampleMs / 1000;
          } else await sleep(sampleMs);
          rows = samples;
          samples = null;
        }
        viewSock.send(JSON.stringify({ type: "screenshot", file: outFile }));
        const t0 = Date.now();
        while (Date.now() - t0 < 8000) {
          if (existsSync(outFile) && statSync(outFile).size > 10000) break;
          await sleep(150);
        }
        if (sampleMs) {
          const png = readFileSync(outFile);
          if (png.readUInt32BE(16) !== Number(resW) || png.readUInt32BE(20) !== Number(resH)) throw new Error("Unexpected resolution");
          const ms = rows.map(r => r[0]).sort((a, b) => b - a);
          const total = ms.reduce((a, b) => a + b, 0);
          if (!ms.length || ms.some(n => !(n > 0)) || total < sampleMs * 0.9) throw new Error("Incomplete frame sample");
          const fps = a => 1000 * a.length / a.reduce((x, y) => x + y, 0);
          const focused = rows.every(r => r[4] === 1);
          if (!focused) console.warn("Invalid performance run: focus lost", v.name);
          const stats = { focused, fps: fps(ms), low1: fps(ms.slice(0, Math.ceil(ms.length / 100))), frames: ms.length };
          console.log(v.name, stats);
          writeFileSync(outFile + ".json", JSON.stringify({ ...stats, camera: { cam: v.lastCam ?? v.cam, look: v.lastLook ?? v.look, fov: v.fov }, ball: v.lastBall ?? ball, ballR, sampleMs, execCmds, key, source: packetPath ? "game" : "field",
            columns: ["wallMs", "gpuMs", "gameMs", "renderMs", "focus", ...(rows[0].length === 6 ? ["stylePercent"] : [])], rows }));
        }
        console.log("Captured:", outFile, existsSync(outFile) ? statSync(outFile).size : "MISSING");
      }
    }
  }
} finally {
  await shutdown();
  server.close();
  writeFileSync(path.join(outDir, "audits.jsonl"), audits.join("\n") + "\n");
}
if (invalidMaterial) throw new Error("Invalid benchmark material: " + invalidMaterial);
