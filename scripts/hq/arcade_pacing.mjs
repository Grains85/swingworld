// Run from the repository root through tools/agents/unreal_lock.sh.
// Measure the standalone renderer. Keep shots and cross-mode loads in the
// continuous sample, including the time spent waiting for the "shown" ack.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { registerHooks } from "node:module";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { framePacing, focusLoss } from "./frame_pacing.mjs";
import { captureShutdown } from "./stop_capture.mjs";

registerHooks({
  resolve(id, ctx, next) {
    return next(id.startsWith(".") && !/\.\w+$/.test(id) ? id + ".ts" : id, ctx);
  },
});
const { acceptHqSocket } = await import("../../server/hqSocket.ts");
const { BlockkaosTrilogyMode } = await import("../../src/modes/arena/blockkaos/BlockkaosTrilogyMode.ts");
const noop = () => {};
const audio = { hit: noop, whoosh: noop, explode: noop, cheer: noop, sparkle: noop };
const ctx = {
  assets: {}, audio, renderer: {}, overlay: {},
  setHint: noop, setChoice: noop, showResults: noop, showStats: noop,
  switchMode: noop, enterWorld: noop, onPonyReward: noop, onPonySelect: noop,
  onTrainResult: noop, onTrainResults: noop,
};
let socket, packet, shown, failed;
const server = createServer((req, res) => {
  if (!packet || !req.url?.startsWith("/hq/hole")) return res.writeHead(404).end();
  res.writeHead(200, {"Content-Type":"application/octet-stream", "Content-Length":packet.length});
  res.end(packet);
});
server.on("upgrade", (req, stream, head) => {
  socket = acceptHqSocket(req, stream, head, {
    onMessage(text) {
      try {
        if (JSON.parse(text).type === "shown") shown = true;
      } catch {
        failed = "Invalid renderer response";
      }
    },
    onClose() { failed = "Unreal disconnected"; },
  });
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const bin = process.env.UE_BIN || "/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor";
const child = spawn(bin, [resolve("unreal/SwingworldHQ.uproject"), "-game", "-DisablePython",
  "-ResX=1920", "-ResY=1080", "-WINDOWED", "-ForceRes", "-HqPort="+server.address().port,
  "-NoSound", "-HqFrameTimings", "-nosplash", "-Unattended", "-stdout", "-FullStdOutLogOutput"],
  {stdio:["ignore","pipe","pipe"]});
child.on("error", err => { failed = err.message; });
child.on("exit", () => { failed = "Unreal exited"; });
const shutdown = captureShutdown(child, () => socket);
const frames = [];
let phase = "startup";
let lostFocus = false;
for (const input of [child.stdout,child.stderr]) {
  createInterface({input}).on("line", line => {
    if (line.includes("[HQ_COLLECTION]") || line.includes("VOXEL_COMMIT")) console.log(phase, line);
    const m = line.match(/\[HQ_TIMING\] wall=([\d.]+) gpu=([\d.]+) game=([\d.]+) render=([\d.]+) focus=(\d+) scale=(\d+)/);
    if (!m) {
      if (line.includes("[HQ_TIMING]")) failed = "Malformed frame timing";
      return;
    }
    const [,wall,gpu,game,render,focus,scale] = m.map(Number);
    if (!focus && !lostFocus) {
      console.error(JSON.stringify({event:"focus-lost",phase,frame:frames.length}));
      lostFocus = true;
    }
    frames.push([wall,gpu,focus,scale,game,render]);
    if (wall>1000/60) console.log({phase,wall,gpu,game,render,scale,focus});
  });
}
async function waitFor(test) {
  for (let i=0;i<600;i++) {
    if (failed) throw Error(failed);
    if (test()) return;
    await sleep(100);
  }
  throw Error("Timeout in "+phase);
}
function report(name, start) {
  if (failed) throw Error(failed);
  const rows = frames.slice(start);
  const loss = focusLoss(rows);
  if (loss || (lostFocus && name === "continuous-after-first-load")) {
    console.error(JSON.stringify({name, valid:false, frames:rows.length, focusLoss:loss,
      reason:"Focus lost during run"}));
    return;
  }
  const scales = rows.map(r => r[3]);
  const walls = rows.map(r => r[0]);
  console.log(JSON.stringify({name, frames:rows.length, ...framePacing(rows),
    maxMs:Math.max(...walls), fps:+(1000*rows.length/walls.reduce((a,b)=>a+b,0)).toFixed(2),
    scale:[Math.min(...scales), Math.max(...scales)]}));
}
const send = data => socket.send(JSON.stringify(data));
try {
  await waitFor(()=>socket);
  let live;
  for (const [type,stages] of [["story",[0,1,3,6]],["bomb",[0,1,2,4,7,18,19]],["range",[0,1,3]]]) {
    const mode = new BlockkaosTrilogyMode(audio,ctx,type,"blockkaos-"+type);
    mode.start();
    mode.resize(1920,1080);
    for (const index of stages) {
      phase = type+"-"+index+"-load";
      const begin = frames.length;
      mode.loadStage(index,true);
      mode.travelDuration = 0;
      if (!index) for(let i=0;i<100;i++) mode.update(1/60);
      packet = Buffer.from(mode.hqHole());
      shown = false;
      send({type:"hole",key:mode.hqKey()});
      await waitFor(()=>shown);
      async function run(ticks) {
        for(let i=0;i<ticks;i++) {
          mode.update(1/60);
          send({type:"frame",...mode.hqFrame()});
          await sleep(16);
        }
      }
      await run(155);
      report(phase,begin);
      live ??= frames.length;
      phase = type+"-"+index+"-shot";
      const start = frames.length;
      const [x,y,z] = mode.spec.targetPos;
      mode.onShot({speed:.7,direction:0,loft:.16,landAt:{x,y,z}});
      await run(151);
      report(phase,start);
    }
    mode.dispose();
  }
  report("continuous-after-first-load",live);
  if (lostFocus) throw Error("Invalid timing or focus: repeat the full run in the foreground");
} finally {
  await shutdown();
  server.close();
}
