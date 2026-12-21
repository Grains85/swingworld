import { createServer, type ServerResponse } from "node:http";
import { open, readFile, stat } from "node:fs/promises";
import { eventsFromProteeLine } from "./proteeParse.ts";
import { parseRoundDocument, type RoundShot } from "./gsproParse.ts";
import { launchFromPlayerLogLine, mphToMs, spinFromLaunch, type LaunchLogShot } from "./gsproLaunchParse.ts";
import { readDirection, sideFromDirection, speedFromShot } from "./direction.ts";
import { launchFromPath, launchFromShot } from "../src/physics/launch.ts";
import { defaultPlayerLog, defaultProteeRoot, defaultRoundFile, todayLogPath } from "./paths.ts";

type Client = ServerResponse;

const PORT = Number(process.env.SWINGWORLD_OBSERVER_PORT ?? 8787);
const POLL_MS = 80;
const ROUND_DUP_MS = 25000;

const clients = new Set<Client>();
const seenShots = new Set<string>();
let primedRound = false;
let logOffset = 0;
let logBuffer = "";
let logPrimed = false;
let playerOffset = 0;
let playerBuffer = "";
let playerPrimed = false;
let lastHitAt: number | null = null;
let lastReady = false;
let roundReadAt = 0;
let logReadAt = 0;
let playerReadAt = 0;
let roundEventAt = 0;
let vxEventAt = 0;
const pendingLaunches: { at: number; ballSpeedMph: number; shotId: string }[] = [];

const proteeRoot = process.env.SWINGWORLD_PROTEE_ROOT ?? defaultProteeRoot();
const roundFile = process.env.SWINGWORLD_ROUND_FILE ?? defaultRoundFile();
const playerLog = process.env.SWINGWORLD_PLAYER_LOG ?? defaultPlayerLog();

function send(event: Record<string, unknown>): void {
  const payload = `data: ${JSON.stringify({ ...event, at: Date.now() })}\n\n`;
  for (const client of clients) client.write(payload);
}

async function readNewBytes(file: string, offset: number): Promise<{ size: number; chunk: string } | null> {
  const info = await stat(file);
  if (info.size === offset) return { size: info.size, chunk: "" };
  if (info.size < offset) offset = 0;
  const handle = await open(file, "r");
  try {
    const length = info.size - offset;
    const buf = Buffer.alloc(length);
    await handle.read(buf, 0, length, offset);
    return { size: info.size, chunk: buf.toString("utf8") };
  } finally {
    await handle.close();
  }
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
      logReadAt = Date.now();
      logOffset = info.size;
      logPrimed = true;
      return;
    }
    if (info.size === logOffset) return;
    const next = await readNewBytes(file, logOffset);
    if (!next) return;
    logReadAt = Date.now();
    logOffset = next.size;
    logBuffer += next.chunk;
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

async function pollPlayerLog(): Promise<void> {
  if (!playerLog) return;
  try {
    const info = await stat(playerLog);
    if (playerPrimed && info.size === playerOffset) playerReadAt = Date.now();
    if (info.size < playerOffset) {
      playerOffset = 0;
      playerBuffer = "";
    }
    if (!playerPrimed) {
      playerReadAt = Date.now();
      playerOffset = info.size;
      playerPrimed = true;
      return;
    }
    if (info.size === playerOffset) return;
    const next = await readNewBytes(playerLog, playerOffset);
    if (!next) return;
    playerReadAt = Date.now();
    roundReadAt = Date.now();
    playerOffset = next.size;
    playerBuffer += next.chunk;
    const lines = playerBuffer.split(/\r?\n/);
    playerBuffer = lines.pop() ?? "";
    for (const line of lines) {
      const launch = launchFromPlayerLogLine(line);
      if (!launch) continue;
      if (seenShots.has(launch.shotId)) continue;
      seenShots.add(launch.shotId);
      roundEventAt = Date.now();
      publishLaunch(launch);
    }
  } catch {
    playerPrimed = false;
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
      if (isDuplicateOfLaunch()) continue;
      roundEventAt = Date.now();
      publishShot(shot);
    }
  } catch {
    // File missing or mid-write. Next poll retries. Do not prime on absence.
  }
}

function isDuplicateOfLaunch(): boolean {
  const now = Date.now();
  while (pendingLaunches.length && now - pendingLaunches[0]!.at > ROUND_DUP_MS) pendingLaunches.shift();
  if (!pendingLaunches.length) return false;
  pendingLaunches.shift();
  return true;
}

function publishLaunch(shot: LaunchLogShot): void {
  const hitAt = lastHitAt;
  lastHitAt = null;
  const ballSpeedMs = mphToMs(shot.ballSpeedMph);
  const direction = (shot.azimuthDeg * Math.PI) / 180;
  const launchAngle = (shot.launchAngleDeg * Math.PI) / 180;
  const spin = spinFromLaunch(shot);
  const launch = launchFromShot({
    speed: Math.min(1, Math.max(0.12, ballSpeedMs / 70)),
    direction,
    loft: Math.min(1, Math.max(0, launchAngle / 0.45)),
    ballSpeedMs,
    launchAngle,
    backspinRpm: spin.backspinRpm ?? undefined,
    sidespinRpm: spin.sidespinRpm ?? undefined,
  });
  pendingLaunches.push({ at: Date.now(), ballSpeedMph: shot.ballSpeedMph, shotId: shot.shotId });
  send({
    type: "shotRegistered",
    source: "hardware",
    shotId: shot.shotId,
    speed: Math.min(1, Math.max(0.12, ballSpeedMs / 70)),
    direction: launch.direction,
    loft: launch.launchAngle < 0.08 ? 0.04 : 0.4,
    ballSpeedMs: launch.ballSpeedMs,
    launchAngle: launch.launchAngle,
    backspinRpm: launch.backspinRpm,
    sidespinRpm: launch.sidespinRpm,
    side: sideFromDirection(direction),
    method: "launch-log",
    hitAt,
    directionAt: Date.now(),
    latencyMs: hitAt ? Date.now() - hitAt : null,
  });
}

function roundBallSpeedMs(shot: RoundShot): number {
  const raw = shot.ballSpeed ?? (playerPrimed ? 27 : 12);
  // Live GSPro stores BallSpeed in mph, matching Player.log. Recorded fixtures stay m/s.
  return playerPrimed ? mphToMs(raw) : raw;
}

function publishShot(shot: RoundShot): void {
  const reading = readDirection(shot);
  const hitAt = lastHitAt;
  lastHitAt = null;
  const ballSpeedMs = roundBallSpeedMs(shot);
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
    speed: speedFromShot({ ...shot, ballSpeed: ballSpeedMs }),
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
    const gsproReadAt = Math.max(roundReadAt, playerReadAt);
    res.end(
      JSON.stringify({
        proteeRoot,
        roundFile,
        playerLog,
        logPrimed,
        primedRound,
        playerPrimed,
        clients: clients.size,
        gspro: signal(gsproReadAt, roundEventAt),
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
  console.log(`GSPro Player.log: ${playerLog ?? "(saknas)"}`);
});

async function poll(): Promise<void> {
  await pollLog();
  await pollPlayerLog();
  await pollRound();
  setTimeout(poll, POLL_MS);
}
void poll();
