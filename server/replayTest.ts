import assert from "node:assert/strict";
import { mkdir, writeFile, appendFile, readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseRoundDocument } from "./gsproParse.ts";
import { readDirection } from "./direction.ts";
import { eventsFromProteeLine } from "./proteeParse.ts";
import { launchFromPlayerLogLine, mphToMs } from "./gsproLaunchParse.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = path.join(root, "fixtures", "recorded");
const work = path.join(root, "fixtures", "replay-work");

type SseEvent = Record<string, unknown> & { type?: string; at?: number };

async function main(): Promise<void> {
  const report: Record<string, unknown> = { recorded: {}, vx: { tested: false } };

  const left = readDirection(parseRoundDocument(await readFile(path.join(fixtures, "short-left.json"), "utf8"))![1]!);
  const right = readDirection(parseRoundDocument(await readFile(path.join(fixtures, "short-right.json"), "utf8"))![1]!);
  const straight = readDirection(parseRoundDocument(await readFile(path.join(fixtures, "short-straight.json"), "utf8"))![0]!);
  const aimed = readDirection(parseRoundDocument(await readFile(path.join(fixtures, "aimed-left.json"), "utf8"))![0]!);

  report.direction = {
    shortLeft: left,
    shortRight: right,
    shortStraight: straight,
    aimedLeftOfThirty: aimed,
    leftOk: left.side === "left" && left.method === "early-path",
    rightOk: right.side === "right" && right.method === "early-path",
    straightOk: straight.side === "straight",
    aimedOk: aimed.side === "left",
  };

  const logLines = (await readFile(path.join(fixtures, "protee-session.log"), "utf8")).split(/\n/);
  const parsed = logLines.flatMap((line) => eventsFromProteeLine(line));
  report.proteeParse = {
    ready: parsed.some((event) => event.kind === "ready"),
    hits: parsed.filter((event) => event.kind === "hit").length,
  };

  const launchLine = (await readFile(path.join(fixtures, "player-launch.log"), "utf8"))
    .split(/\n/)
    .map((line) => launchFromPlayerLogLine(line))
    .find((shot) => shot !== null);
  report.launchParse = {
    found: Boolean(launchLine),
    left: launchLine?.azimuthDeg === -6.5,
    mph: launchLine?.ballSpeedMph === 25.4,
    ms: launchLine ? mphToMs(launchLine.ballSpeedMph) : null,
  };

  await mkdir(path.join(work, "Logs"), { recursive: true });
  const logPath = path.join(work, "Logs", todayName());
  const roundPath = path.join(work, "currentRound.dat");
  const playerPath = path.join(work, "Player.log");
  await writeFile(logPath, "history\n", "utf8");
  await writeFile(roundPath, await readFile(path.join(fixtures, "round-prime.json"), "utf8"));
  await writeFile(playerPath, "history\n", "utf8");

  const child = spawn(
    process.execPath,
    ["--experimental-strip-types", path.join(root, "server", "observer.ts")],
    {
      env: {
        ...process.env,
        SWINGWORLD_OBSERVER_PORT: "8791",
        SWINGWORLD_PROTEE_ROOT: work,
        SWINGWORLD_ROUND_FILE: roundPath,
        SWINGWORLD_PLAYER_LOG: playerPath,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  try {
    await waitForHealth(8791);
    const events: SseEvent[] = [];
    const source = await openSse(8791, events);
    await sleep(200);
    const health = async () => (await fetch("http://127.0.0.1:8791/health")).json();
    const before = await health();
    assert.equal(before.gspro, "waiting");
    assert.equal(before.vx, "waiting");

    await appendFile(logPath, "2026-09-16 12:02:44.2200|INFO|33|VX status changed: READY FOR SHOT|\n");
    await waitFor(events, (event) => event.type === "ballReady", 1500);
    assert.equal(before.ballReady, false);
    assert.equal((await health()).ballReady, true);
    const helloSeen: SseEvent[] = [];
    const late = await openSse(8791, helloSeen);
    const hello = await waitFor(helloSeen, (event) => event.type === "hello", 1500);
    assert.equal(hello.ballReady, true);
    late.close?.();
    await appendFile(logPath, "2026-09-16 12:02:45.0000|INFO|33|VX status changed: FINDING BALL|\n");
    await waitFor(events, (event) => event.type === "ballFinding", 1500);
    assert.equal((await health()).ballReady, false);
    await appendFile(logPath, "2026-09-16 12:02:46.0000|INFO|33|VX status changed: READY FOR SHOT|\n");
    await waitFor(events, (event) => event.type === "ballReady" && events.filter((e) => e.type === "ballReady").length >= 2, 1500);

    const hitWriteAt = Date.now();
    await appendFile(
      logPath,
      "2026-09-16 12:02:50.4447|INFO|50|Received trigger 16 buffer image 1 of the 49|\n",
    );
    const impact = await waitFor(events, (event) => event.type === "shotImpact", 1500);
    const impactMs = Date.now() - hitWriteAt;

    await sleep(350);
    const directionWriteAt = Date.now();
    await writeFile(roundPath, await readFile(path.join(fixtures, "short-left.json"), "utf8"));
    const registered = await waitFor(events, (event) => event.type === "shotRegistered", 1500);
    assert.equal(registered.totalDistance, 6.8);
    const directionMs = Date.now() - directionWriteAt;

    await appendFile(logPath, "2026-09-16 12:03:10.1000|INFO|50|Received trigger 17 buffer image 1 of the 49|\n");
    await waitFor(events, (event) => event.type === "shotImpact" && event.triggerId === "17", 1500);
    const launchWriteAt = Date.now();
    await appendFile(playerPath, await readFile(path.join(fixtures, "player-launch.log"), "utf8"));
    const launched = await waitFor(
      events,
      (event) => event.type === "shotRegistered" && event.method === "launch-log",
      1500,
    );
    const launchMs = Date.now() - launchWriteAt;
    assert.equal(launched.side, "left");
    assert.ok(typeof launched.ballSpeedMs === "number" && Math.abs(Number(launched.ballSpeedMs) - mphToMs(25.4)) < 0.05);
    await writeFile(roundPath, await readFile(path.join(fixtures, "short-right.json"), "utf8"));
    await sleep(250);

    // Reused GSPro shot id (e.g. after restarting a hole/range session) & no trailing newline must still fire instantly
    const reusedLine = "LaunchExt Vars: sp 31,2, el 11,5, az 4,2, ts 3200,0, sa 2,0, cy 1, id 99";
    await appendFile(playerPath, reusedLine);
    const reusedLaunched = await waitFor(
      events,
      (event) =>
        event.type === "shotRegistered" &&
        event.method === "launch-log" &&
        event.shotId !== launched.shotId,
      1500,
    );
    assert.equal(reusedLaunched.side, "right");

    const after = await health();
    assert.equal(after.ballReady, false);
    assert.equal(after.gspro, "active");
    assert.equal(after.vx, "active");
    const hitToDirectionMs =
      typeof registered.directionAt === "number" && typeof impact.hitAt === "number"
        ? Number(registered.directionAt) - Number(impact.hitAt)
        : null;

    report.recorded = {
      readySeen: events.some((event) => event.type === "ballReady"),
      impactSeen: Boolean(impact),
      impactMs,
      directionMs,
      hitToDirectionMs,
      registeredSide: registered.side,
      launchMs,
      launchSide: launched.side,
      launchBeforeBallStop: launchMs < 500,
      oneShotOneEvent: events.filter((event) => event.type === "shotRegistered").length === 3,
    };
    source.close();
  } finally {
    child.kill();
  }

  const out = path.join(root, "fixtures", "replay-report.json");
  await writeFile(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  const direction = report.direction as Record<string, unknown>;
  const recorded = report.recorded as Record<string, unknown>;
  const launchParse = report.launchParse as Record<string, unknown>;
  if (!direction.leftOk || !direction.rightOk || !direction.straightOk || !direction.aimedOk) {
    throw new Error("Riktningstestet med inspelad data misslyckades");
  }
  if (!launchParse.found || !launchParse.left || !launchParse.mph) {
    throw new Error("Player.log launch-parsning misslyckades");
  }
  if (!recorded.readySeen || !recorded.impactSeen || recorded.registeredSide !== "left") {
    throw new Error("Replay av redo/träff/riktning misslyckades");
  }
  if (!recorded.launchBeforeBallStop || recorded.launchSide !== "left" || !recorded.oneShotOneEvent) {
    throw new Error("Launch-loggen gav inte omedelbar slagdata");
  }
}

function todayName(): string {
  const day = new Date();
  const stamp = [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, "0"),
    String(day.getDate()).padStart(2, "0"),
  ].join("-");
  return `LogFile-${stamp}.txt`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(port: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < 4000) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return;
    } catch {
      // still starting
    }
    await sleep(50);
  }
  throw new Error("Observer startade inte");
}

async function openSse(port: number, events: SseEvent[]): Promise<{ close: () => void }> {
  const res = await fetch(`http://127.0.0.1:${port}/events`);
  if (!res.body) throw new Error("SSE saknas");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let closed = false;
  void (async () => {
    while (!closed) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() ?? "";
      for (const part of parts) {
        const line = part.split("\n").find((entry) => entry.startsWith("data: "));
        if (!line) continue;
        events.push(JSON.parse(line.slice(6)) as SseEvent);
      }
    }
  })();
  return {
    close: () => {
      closed = true;
      void reader.cancel();
    },
  };
}

async function waitFor(
  events: SseEvent[],
  pred: (event: SseEvent) => boolean,
  timeout: number,
): Promise<SseEvent> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const found = events.find(pred);
    if (found) return found;
    await sleep(20);
  }
  throw new Error("Väntade förgäves på händelse");
}

await main();
