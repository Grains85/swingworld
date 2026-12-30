// macOS live gameplay benchmark. See REFERENCE_HOLE.md. Timing evidence only.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";
import { randomUUID } from "node:crypto";
process.env.SWINGWORLD_SKIP_OBSERVER = "1";
if (process.platform !== "darwin" || !process.env.OUT)
    throw Error("Run on macOS with OUT set to a fresh folder.");
const nonce = randomUUID();
const engine = process.env.SWINGWORLD_EDITOR || "/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor";
fs.accessSync(engine, fs.constants.X_OK);
const out = path.resolve(process.env.OUT);
fs.mkdirSync(out);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let proc, active = "", done = false, win, events = [];
// A GC or streaming hitch can straddle two named phases. Keep a second
// uninterrupted view of play from the first tee sample through the putt.
let measuring = false;
const rows = { continuous: [] }, log = fs.createWriteStream(out + "/engine.log");
function windowId() {
    const code = 'import CoreGraphics; let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String:Any]]; for w in info { let o = w["kCGWindowOwnerPID"] as? Int ?? 0; if o == ' + proc.pid + ' { let l = w["kCGWindowLayer"] as? Int ?? 0; if l == 0 { print(w["kCGWindowNumber"] ?? "") } } }';
    const out = execFileSync("swift", ["-e", code], { encoding: "utf8" });
    return out.trim().split(/\s+/)[0];
}
// Opt in only for the test host. The game default and other golf modes stay unchanged.
const study = process.env.HQ_SUMMER_STUDY === '1';
const script = fs.readFileSync(new URL("./reference_steps.js", import.meta.url), "utf8").replace("__NONCE__", nonce);
const server = await createServer({
    server: { port: 5393, strictPort: true, host: '127.0.0.1' },
    plugins: [{
        name: 'reference-round',
        transformIndexHtml() {
            return [{ tag: 'script', attrs: { type: 'module' }, children: script, injectTo: 'body' }];
        },
        configureServer(s) {
            s.middlewares.use('/__ref_event', (req, res) => {
                if (req.method !== "POST" || req.headers["x-run"] !== nonce) {
                    res.statusCode = 403;
                    res.end();
                    return;
                }
                const e = new URL(req.url, 'http://localhost').searchParams.get('s') || '';
                events.push(e);
                console.log(e);
                res.end('ok');
                if (e === 'start-tee')
                    measuring = true;
                if (e === 'stop' && active === 'putt')
                    measuring = false;
                if (e.startsWith('start-')) {
                    active = e.slice(6);
                    rows[active] = [];
                }
                if (e === 'stop')
                    active = '';
                if (e === 'done' || e.startsWith('failed'))
                    done = true;
                if (/^capture-(start|end|rest[0-4]|green|putt)$/.test(e)) {
                    try {
                        win ??= windowId();
                        if (/^\d+$/.test(win))
                            execFileSync("screencapture", ["-x", "-o", "-l", win, out + "/" + e + ".png"]);
                    }
                    catch (err) {
                        console.log('no window capture');
                    }
                }
            });
        }
    }]
});
await server.listen();
try {
    const args = [process.cwd() + "/unreal/SwingworldHQ.uproject", "-game", "-DisablePython", "-ForceRes", "-ResX=1920", "-ResY=1080", "-WINDOWED", "-HqFrameTimings", "-HqPort=8787", "-HqWebUrl=http://127.0.0.1:5393/?hqHost=1&dev=1&mode=autumn-ridge" + (study ? "&hqSummerStudy=1" : ""), "-nosplash", "-NoSound", "-Unattended", "-stdout", "-FullStdOutLogOutput", ...process.argv.slice(2)];
    proc = spawn(engine, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    proc.stderr.pipe(log, { end: false });
    let rest = "";
    proc.stdout.on('data', d => {
        log.write(d);
        const lines = (rest + d.toString()).split('\n');
        rest = lines.pop();
        for (const l of lines) {
            const t = l.match(/HQ_TIMING\] wall=([\d.]+) gpu=([\d.]+).*focus=(\d)/);
            if (t && measuring)
                rows.continuous.push(t.slice(1).map(Number));
            if (t && active)
                rows[active].push(t.slice(1).map(Number));
        }
    });
    for (let i = 0; i < 400 && !done && proc.exitCode === null; i++)
        await sleep(500);
    const phases = ['tee', 'flight', 'shot', 'repeat', 'approach0', 'green', 'putt'];
    const namedFrames = Object.entries(rows).reduce((n, [key, values]) =>
        n + (key === 'continuous' ? 0 : values.length), 0);
    const drives = events.filter(e => e.startsWith('land ')).map(e => JSON.parse(e.substring(5)));
    const lies = drives.map(d => d.ball);
    const holed = events.some(e => e.startsWith('puttResult ') && JSON.parse(e.slice(11)).holed);
    if (rows.continuous.length < namedFrames || !events.includes('standard-ball') || drives.some(d => d.ballType !== null) || !holed || !events.includes('done') || phases.some(k => !rows[k]?.length) ||
        Object.values(rows).some(a => a.some(([w, , focus]) => focus !== 1 || !(w > 0))) ||
        lies.length !== 2 || Math.hypot(lies[0].x - lies[1].x, lies[0].z - lies[1].z) > 0.001 ||
        !['start', 'green', 'putt'].every(k => fs.existsSync(path.join(out, 'capture-' + k + '.png')))) {
        console.error("Incomplete, unfocused or inconsistent run. Inspect motion.json before using timings.");
        process.exitCode = 1;
    }
}
finally {
    if (proc && proc.exitCode === null) {
        proc.kill('SIGTERM');
        for (let i = 0; i < 30 && proc.exitCode === null && !proc.signalCode; i++)
            await sleep(400);
    }
    await server.close();
    log.end();
    fs.writeFileSync(out + '/motion.json', JSON.stringify({ events, rows, options: process.argv.slice(2) }));
    for (const [k, a] of Object.entries(rows)) {
        const w = a.map(x => x[0]).sort((a, b) => b - a);
        const fps = t => !t.length ? null : 1000 * t.length / t.reduce((a, b) => a + b, 0);
        console.log(k, w.length, fps(w), fps(w.slice(0, Math.ceil(w.length / 100))));
    }
}
