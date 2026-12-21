import { createServer, type ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { eventsFromProteeLine } from "./proteeParse.ts";
import { parseRoundDocument, type RoundShot } from "./gsproParse.ts";
import { readDirection, speedFromShot } from "./direction.ts";
import { launchFromPath } from "../src/physics/launch.ts";
import { defaultProteeRoot, defaultRoundFile, todayLogPath } from "./paths.ts";

type Client = ServerResponse;

const PORT = Number(process.env.SWINGWORLD_OBSERVER_PORT ?? 8787);
const POLL_MS = 80;

const clients = new Set<Client>();
const seenShots = new Set<string>();
let primedRound = false;
let logOffset = 0;
let logBuffer = "";
let logPrimed = false;
let lastHitAt: number | null = null;
let lastReady = false;
let roundReadAt = 0;
let logReadAt = 0;
let roundEventAt = 0;
let vxEventAt = 0;

const proteeRoot = process.env.SWINGWORLD_PROTEE_ROOT ?? defaultProteeRoot();
const roundFile = process.env.SWINGWORLD_ROUND_FILE ?? defaultRoundFile();

function send(event: Record<string, unknown>): void {
  const payload = `data: ${JSON.stringify({ ...event, at: Date.now() })}\n\n`;
  for (const client of clients) client.write(payload);
}

async function pollLog(): Promise<void> {
  if (!proteeRoot) return;
  const file = todayLogPath(proteeRoot);
  try {
    const info = await stat(file);
    if (logPrimed && info.size === logOffset) logReadAt = Date.now();
    if (info.size < logOffset) {
      logOffset = 0;
      logBuffer = "";
    }
    if (!logPrimed) {
      await readFile(file);
      logReadAt = Date.now();
      logOffset = info.size;
      logPrimed = true;
      return;
    }
    if (info.size === logOffset) return;
    const handle = await readFile(file);
    logReadAt = Date.now();
    const chunk = handle.subarray(logOffset).toString("utf8");
    logOffset = handle.length;
    logBuffer += chunk;
    const lines = logBuffer.split(/\r?\n/);
    logBuffer = lines.pop() ?? "";
    for (const line of lines) {
      for (const event of eventsFromProteeLine(line)) {
        vxEventAt = Date.now();
        if (event.kind === "ready" && !lastReady) {
          lastReady = true;
          send({ type: "ballReady", source: "hardware" });
        }
        if (event.kind === "finding") lastReady = false;
        if (event.kind === "hit") {
          lastReady = false;
          lastHitAt = Date.now();
          send({ type: "shotImpact", source: "hardware", triggerId: event.triggerId, hitAt: lastHitAt });
        }
      }
    }
  } catch {
    logPrimed = false;
  }
}

async function pollRound(): Promise<void> {
  if (!roundFile) return;
  try {
    const text = await readFile(roundFile, "utf8");
    const shots = parseRoundDocument(text);
    if (!shots) return;
    roundReadAt = Date.now();
    if (!primedRound) {
      for (const shot of shots) seenShots.add(shot.shotId);
      primedRound = true;
      return;
    }
    for (const shot of shots) {
      if (seenShots.has(shot.shotId)) continue;
      seenShots.add(shot.shotId);
      roundEventAt = Date.now();
      publishShot(shot);
    }
  } catch {
    // File missing or mid-write. Next poll retries. Do not prime on absence.
  }
}

function publishShot(shot: RoundShot): void {
  const reading = readDirection(shot);
  const hitAt = lastHitAt;
  lastHitAt = null;
  const ballSpeedMs = shot.ballSpeed ?? 12;
  const launch = launchFromPath(shot.path, ballSpeedMs, reading.direction, {
    launchAngle: shot.launchAngleDeg === null ? null : (shot.launchAngleDeg * Math.PI) / 180,
    backspinRpm: shot.backspinRpm,
    sidespinRpm: shot.sidespinRpm,
    totalDistance: shot.totalDistance,
  });
  send({
    type: "shotRegistered",
    source: "hardware",
    shotId: shot.shotId,
    speed: speedFromShot(shot),
    direction: reading.direction,
    loft: (shot.totalDistance ?? 20) < 12 ? 0.04 : 0.4,
    totalDistance: shot.totalDistance ?? undefined,
    ballSpeedMs: launch.ballSpeedMs,
    launchAngle: launch.launchAngle,
    backspinRpm: launch.backspinRpm,
    sidespinRpm: launch.sidespinRpm,
    side: reading.side,
    method: reading.method,
    hitAt,
    directionAt: Date.now(),
    latencyMs: hitAt ? Date.now() - hitAt : null,
  });
}

function signal(readAt: number, eventAt: number) {
  if (Date.now() - readAt > 2500) return "missing";
  return Date.now() - eventAt < 60000 ? "active" : "waiting";
}

const server = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        proteeRoot,
        roundFile,
        logPrimed,
        primedRound,
        clients: clients.size,
        gspro: signal(roundReadAt, roundEventAt),
        vx: signal(logReadAt, vxEventAt),
      }),
    );
    return;
  }
  if (req.url === "/events") {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    res.write(`data: ${JSON.stringify({ type: "hello", at: Date.now() })}\n\n`);
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Swingworld observer http://127.0.0.1:${PORT}`);
  console.log(`ProTee root: ${proteeRoot ?? "(saknas)"}`);
  console.log(`GSPro round: ${roundFile ?? "(saknas)"}`);
});

async function poll(): Promise<void> {
  await pollLog();
  await pollRound();
  setTimeout(poll, POLL_MS);
}
void poll();
