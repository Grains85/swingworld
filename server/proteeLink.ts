import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseProteeLinkBall,
  parseProteeLinkClub,
  proteeLinkShotFromBall,
  proteeLinkStatusConnected,
  proteeLinkStatusReady,
  type ProteeLinkClub,
  type ProteeLinkShot,
} from "./proteeLinkParse.ts";

export type ProteeLinkStatus = {
  listening: boolean;
  connected: boolean;
  clients: number;
  port: number;
  connectedDevices: string[];
  lastDeviceId: string | null;
  ballDetected: boolean;
  ready: boolean;
  shotCount: number;
  lastHeartbeatAt: number | null;
  lastShotAt: number | null;
  reason: string | null;
};

export type ProteeLinkOptions = {
  onShot?: (shot: ProteeLinkShot) => void;
  onBallReady?: (info: { deviceId: string; ready: boolean; ballDetected: boolean }) => void;
  onBallFinding?: (info: { deviceId: string; ready: boolean; ballDetected: boolean }) => void;
  onStatusChange?: (status: ProteeLinkStatus) => void;
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "protee-link");
const SOURCE = path.join(ROOT, "SwingworldProTeeLink.cs");
const EXE = path.join(ROOT, "SwingworldProTeeLink.exe");
const DLL = path.join(ROOT, "ProTeeConnector.dll");
const CSC = path.join(process.env.WINDIR ?? "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");

function emptyStatus(reason: string | null): ProteeLinkStatus {
  return {
    listening: false,
    connected: false,
    clients: 0,
    port: 0,
    connectedDevices: [],
    lastDeviceId: null,
    ballDetected: false,
    ready: false,
    shotCount: 0,
    lastHeartbeatAt: null,
    lastShotAt: null,
    reason,
  };
}

export function compileProteeLinkBridge(): { ok: boolean; reason: string | null } {
  if (process.platform !== "win32") return { ok: false, reason: "windows_only" };
  if (!existsSync(DLL)) return { ok: false, reason: "dll_missing" };
  if (!existsSync(SOURCE)) return { ok: false, reason: "source_missing" };
  const exeFresh =
    existsSync(EXE) && statSync(EXE).mtimeMs >= statSync(SOURCE).mtimeMs && statSync(EXE).mtimeMs >= statSync(DLL).mtimeMs;
  if (exeFresh) return { ok: true, reason: null };
  if (!existsSync(CSC)) return { ok: false, reason: "compiler_missing" };
  const built = spawnSync(CSC, ["/nologo", "/platform:x64", "/optimize+", `/out:${EXE}`, SOURCE], {
    cwd: ROOT,
    encoding: "utf8",
    windowsHide: true,
  });
  if (built.status !== 0 || !existsSync(EXE)) {
    const detail = (built.stderr || built.stdout || "csc failed").trim();
    console.error(`[proteelink] Kunde inte bygga bryggan: ${detail}`);
    return { ok: false, reason: "compile_failed" };
  }
  return { ok: true, reason: null };
}

export class ProteeLinkClient {
  private child: ChildProcess | null = null;
  private buffer = "";
  private stopped = true;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private clubs = new Map<number, ProteeLinkClub>();
  private seenShots = new Set<number>();
  private status: ProteeLinkStatus = emptyStatus("stopped");
  private readonly opts: ProteeLinkOptions;

  constructor(opts: ProteeLinkOptions = {}) {
    this.opts = opts;
  }

  getStatus(): ProteeLinkStatus {
    return { ...this.status, connectedDevices: [...this.status.connectedDevices] };
  }

  start(): void {
    this.stopped = false;
    this.launch();
  }

  async reset(): Promise<ProteeLinkStatus> {
    this.sendCommand("reconnect");
    if (!this.child) this.launch();
    return this.getStatus();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    const child = this.child;
    this.child = null;
    if (child && !child.killed) {
      try {
        child.stdin?.write("quit\n");
      } catch {
        // ignore
      }
      child.kill();
    }
    this.setStatus(emptyStatus("stopped"));
  }

  private launch(): void {
    if (this.stopped || this.child) return;
    const compiled = compileProteeLinkBridge();
    if (!compiled.ok) {
      this.setStatus(emptyStatus(compiled.reason));
      return;
    }
    const child = spawn(EXE, [], {
      cwd: ROOT,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.child = child;
    this.buffer = "";
    this.setStatus({
      ...emptyStatus(null),
      listening: true,
      reason: "waiting",
    });
    console.log("[proteelink] Bryggan väntar på ProTee Labs → Game Options → ProTee Link");

    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => this.onStdout(chunk));
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      const text = chunk.trim();
      if (text) console.error(`[proteelink] ${text}`);
    });
    child.on("exit", (code) => {
      if (this.child === child) this.child = null;
      if (this.stopped) return;
      this.setStatus({
        ...this.status,
        listening: false,
        connected: false,
        clients: 0,
        connectedDevices: [],
        ready: false,
        ballDetected: false,
        reason: `exited_${code ?? "null"}`,
      });
      this.scheduleRestart();
    });
  }

  private scheduleRestart(): void {
    if (this.stopped || this.restartTimer) return;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.launch();
    }, 1500);
    this.restartTimer.unref?.();
  }

  private sendCommand(cmd: string): void {
    try {
      this.child?.stdin?.write(`${cmd}\n`);
    } catch {
      // Bridge restart will recover.
    }
  }

  private onStdout(chunk: string): void {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? "";
    for (const line of lines) this.handleLine(line);
  }

  private handleLine(line: string): void {
    const text = line.trim();
    if (!text) return;
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(text) as Record<string, unknown>;
    } catch {
      console.log(`[proteelink] ${text}`);
      return;
    }
    const type = typeof raw.type === "string" ? raw.type : "";
    this.status.lastHeartbeatAt = Date.now();

    if (type === "log" && typeof raw.text === "string") {
      console.log(`[proteelink] ${raw.text}`);
      return;
    }

    if (type === "status" || type === "statusUpdate" || type === "message" || type === "connect") {
      let connected = this.status.connected;
      if (raw.connected === false || /disconnected/i.test(typeof raw.raw === "string" ? raw.raw : "")) {
        connected = false;
      } else if (type !== "connect" && (raw.connected === true || proteeLinkStatusConnected(raw))) {
        connected = true;
      }
      let ready = this.status.ready;
      if (raw.ready === true || proteeLinkStatusReady(raw)) ready = true;
      if (raw.ready === false || /finding ball|not ready/i.test(typeof raw.raw === "string" ? raw.raw : "")) {
        ready = false;
      }
      const wasReady = this.status.ready;
      this.setStatus({
        ...this.status,
        listening: true,
        connected,
        clients: connected ? 1 : 0,
        connectedDevices: connected ? ["ProTee VX"] : [],
        lastDeviceId: connected ? "ProTee VX" : this.status.lastDeviceId,
        ready,
        ballDetected: ready,
        reason: connected ? null : "waiting",
      });
      if (ready && !wasReady) {
        this.opts.onBallReady?.({ deviceId: "ProTee VX", ready: true, ballDetected: true });
      } else if (!ready && wasReady) {
        this.opts.onBallFinding?.({ deviceId: "ProTee VX", ready: false, ballDetected: false });
      }
      return;
    }

    if (type === "club") {
      const club = parseProteeLinkClub(raw);
      if (club) this.clubs.set(club.shotNumber, club);
      return;
    }

    if (type === "ball") {
      const ball = parseProteeLinkBall(raw);
      if (!ball) return;
      if (this.seenShots.has(ball.shotNumber) && ball.shotNumber !== 0) return;
      if (ball.shotNumber !== 0) this.seenShots.add(ball.shotNumber);
      const shot = proteeLinkShotFromBall(ball, this.clubs.get(ball.shotNumber) ?? null);
      this.status.shotCount += 1;
      this.status.lastShotAt = Date.now();
      this.status.connected = true;
      this.status.clients = 1;
      this.status.connectedDevices = ["ProTee VX"];
      this.status.lastDeviceId = "ProTee VX";
      this.status.ready = false;
      this.status.ballDetected = false;
      this.opts.onShot?.(shot);
      this.opts.onStatusChange?.(this.getStatus());
      this.sendCommand("ready");
    }
  }

  private setStatus(next: ProteeLinkStatus): void {
    this.status = next;
    this.opts.onStatusChange?.(this.getStatus());
  }
}
