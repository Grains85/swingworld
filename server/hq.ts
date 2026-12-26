import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { copyFileSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { acceptHqSocket, type HqSocket } from "./hqSocket.ts";

// ============================================================================
// Swingworld HQ: the Unreal program that draws a course while the game itself
// (rules, ball, scores) goes on running in the browser.
//
//   GET  /hq/status   is there an HQ program on this computer, is it running
//   POST /hq/start    start it
//   POST /hq/stop     close it
//   POST /hq/switch-to-web  open Swingworld in the web browser (?url=, this computer only), then close HQ
//   POST /hq/hole     the browser hands over a hole (hqHole.ts); GET: HQ fetches it
//   WS   /hq/link     ?role=game (the browser) or ?role=view (HQ): each hears the other
// ============================================================================

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAX_HOLE = 64 * 1024 * 1024;

export type HqProgram = { command: string; args: string[]; kind: "packaged" | "editor" };

/** The installed engine's folder, newest version first (UE_ROOT decides when it is set). */
export function findUnreal(env = process.env, platform = process.platform): string | null {
  if (env.UE_ROOT) return existsSync(env.UE_ROOT) ? env.UE_ROOT : null;
  const homes = platform === "win32" ? ["C:\\Program Files\\Epic Games", "D:\\Epic Games", "D:\\Program Files\\Epic Games"] : ["/Users/Shared/Epic Games"];
  for (const home of homes) {
    let found: string[] = [];
    try {
      found = readdirSync(home).filter((n) => /^UE_5\.\d+$/.test(n));
    } catch {
      continue;
    }
    found.sort((a, b) => Number(b.slice(5)) - Number(a.slice(5)));
    if (found[0]) return path.join(home, found[0]);
  }
  return null;
}

export function unrealEditor(engine: string, platform = process.platform): string {
  return platform === "win32"
    ? path.join(engine, "Engine/Binaries/Win64/UnrealEditor.exe")
    : path.join(engine, "Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor");
}

/**
 * macOS shows the Dock icon and the menu bar name of the app bundle a program was started from, and the
 * editor lives in UnrealEditor.app. So HQ runs from Swingworld.app: a copy of that bundle right beside it
 * (the engine's libraries are found relative to it, exactly as from UnrealEditor.app) with Swingworld's
 * name and icon. Made again when the engine or the icon changes. Returns the program to start, or null.
 */
export function swingworldApp(engine: string, root = ROOT): string | null {
  const mac = path.join(engine, "Engine/Binaries/Mac");
  const source = path.join(mac, "UnrealEditor.app");
  const app = path.join(mac, "Swingworld.app");
  const program = path.join(app, "Contents/MacOS/UnrealEditor");
  const icon = path.join(root, "unreal/Build/Mac/Application.icns");
  if (!existsSync(path.join(source, "Contents/MacOS/UnrealEditor")) || !existsSync(icon)) return existsSync(program) ? program : null;
  const stamp = path.join(app, "Contents/Resources/.swingworld");
  const want = [statSync(path.join(source, "Contents/MacOS/UnrealEditor")).mtimeMs, statSync(path.join(source, "Contents/Info.plist")).mtimeMs, statSync(icon).mtimeMs, "v1"].join(" ");
  try {
    if (existsSync(program) && existsSync(stamp) && readFileSync(stamp, "utf8") === want) return program;
  } catch {}
  const temp = path.join(mac, `.Swingworld-${process.pid}.app`);
  try {
    rmSync(temp, { recursive: true, force: true });
    if (spawnSync("ditto", [source, temp]).status !== 0) throw new Error("ditto");
    const resources = path.join(temp, "Contents/Resources");
    // (Unreal's own icon: its .icns and the asset catalog that CFBundleIconName points at)
    rmSync(path.join(resources, "AppIcon.icns"), { force: true });
    rmSync(path.join(resources, "Assets.car"), { force: true });
    copyFileSync(icon, path.join(resources, "Application.icns"));
    const plist = path.join(temp, "Contents/Info.plist");
    const set = (key: string, value: string) => {
      if (spawnSync("plutil", ["-replace", key, "-string", value, plist]).status !== 0) throw new Error(key);
    };
    set("CFBundleName", "Swingworld");
    set("CFBundleDisplayName", "Swingworld");
    set("CFBundleIdentifier", "com.swingworld.hq");
    set("CFBundleIconFile", "Application");
    spawnSync("plutil", ["-remove", "CFBundleIconName", plist]);
    writeFileSync(path.join(resources, ".swingworld"), want);
    if (spawnSync("codesign", ["--force", "--deep", "--sign", "-", temp]).status !== 0) throw new Error("codesign");
    rmSync(app, { recursive: true, force: true });
    renameSync(temp, app);
    spawnSync("touch", [app]);
    spawnSync("/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister", ["-f", app]);
    return program;
  } catch {
    rmSync(temp, { recursive: true, force: true });
    return existsSync(program) ? program : null;
  }
}

/**
 * Unreal checks at startup that it runs from the executable named in the project's target receipt
 * (Launch: .../UnrealEditor.app/...), and otherwise starts that one instead and quits. Point the receipt
 * (written anew by every build, not in git) at Swingworld.app so HQ stays in the branded bundle.
 */
function pointReceiptAtSwingworld(root: string): void {
  const receipt = path.join(root, "unreal/Binaries/Mac/SwingworldHQEditor.target");
  try {
    const text = readFileSync(receipt, "utf8");
    const next = text.replace(/("Launch"\s*:\s*"[^"]*\/Binaries\/Mac\/)UnrealEditor\.app\//, "$1Swingworld.app/");
    if (next !== text) writeFileSync(receipt, next);
  } catch {}
}

/** What to start for HQ: a packaged program under hq/, else the Unreal project once `npm run hq:setup` has built it. */
export function findHqProgram(root = ROOT, env = process.env, platform = process.platform): HqProgram | null {
  // (a window without a frame, over the whole screen: on the Mac, going truly fullscreen while starting
  // could hang the program before it had a window, and HQ never came up)
  const screen = ["-windowed", "-ResX=1920", "-ResY=1080", "-WinX=0", "-WinY=0"];
  if (env.SWINGWORLD_HQ) return existsSync(env.SWINGWORLD_HQ) ? { command: env.SWINGWORLD_HQ, args: screen, kind: "packaged" } : null;
  const packaged =
    platform === "win32"
      ? ["hq/Windows/SwingworldHQ.exe", "hq/SwingworldHQ.exe"]
      : ["hq/Mac/SwingworldHQ.app/Contents/MacOS/SwingworldHQ", "hq/SwingworldHQ.app/Contents/MacOS/SwingworldHQ"];
  for (const p of packaged) {
    const command = path.join(root, p);
    if (existsSync(command)) return { command, args: screen, kind: "packaged" };
  }
  const built = platform === "win32" ? "unreal/Binaries/Win64/UnrealEditor-SwingworldHQ.dll" : "unreal/Binaries/Mac/libUnrealEditor-SwingworldHQ.dylib";
  if (!existsSync(path.join(root, built)) || !existsSync(path.join(root, "unreal/Content/SW/M_Ground.uasset"))) return null;
  const engine = findUnreal(env, platform);
  if (!engine || !existsSync(unrealEditor(engine, platform))) return null;
  // (on the Mac, Swingworld.app so the Dock and the menu bar say Swingworld instead of UnrealEditor)
  const branded = platform === "darwin" ? swingworldApp(engine, root) : null;
  if (branded) pointReceiptAtSwingworld(root);
  const command = branded ?? unrealEditor(engine, platform);
  return { command, args: [path.join(root, "unreal/SwingworldHQ.uproject"), "-game", ...screen], kind: "editor" };
}

/** Only pages served from this computer (and programs, which send no Origin) may use the link. */
export function hqOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

/** Where the browser is sent when HQ hands over to it. */
export const WEB_FALLBACK_URL = "http://localhost:5173/?graphics=web";

/** A page address on this computer (http/https, localhost / 127.0.0.1 / [::1]), or null. */
export function localWebUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return null;
    return u.href;
  } catch {
    return null;
  }
}

/** Open an address in the computer's own web browser. */
export function openInDefaultBrowser(url: string, platform = process.platform): void {
  const [cmd, args]: [string, string[]] =
    platform === "darwin" ? ["open", [url]] : platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    // no browser to open
  }
}

export class HqBridge {
  private child: ChildProcess | null = null;
  private view: HqSocket | null = null;
  private game: HqSocket | null = null;
  private gameIsHost = false;
  private lastWebUrl: string | undefined = undefined;
  private hole: Buffer | null = null;
  private holeKey = "";
  private error: string | null = null;
  /** The program has been told to quit; `again`: start a new one when it has. */
  private stopping = false;
  private again = false;
  private readonly port: number;
  private readonly find: () => HqProgram | null;
  private readonly openBrowser: (url: string) => void;

  constructor(port: number, find: () => HqProgram | null = () => findHqProgram(), openBrowser: (url: string) => void = openInDefaultBrowser) {
    this.port = port;
    this.find = find;
    this.openBrowser = openBrowser;
  }

  /** Open Swingworld in the web browser, then close the HQ window once the answer has gone back. */
  switchToWeb(url: string, delayMs = 400): void {
    this.openBrowser(url);
    setTimeout(() => this.stop(), delayMs).unref();
  }

  status() {
    return { installed: this.find() !== null, running: this.child !== null, connected: this.view !== null, error: this.error };
  }

  attach(server: Server): void {
    server.on("upgrade", (req, stream, head) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const role = url.searchParams.get("role");
      if (url.pathname !== "/hq/link" || (role !== "game" && role !== "view") || !hqOriginAllowed(req.headers.origin)) {
        stream.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        return;
      }
      const isView = role === "view";
      const isHost = url.searchParams.get("host") === "1";
      const socket = acceptHqSocket(req, stream, head, {
        onMessage: (text) => {
          if (!isView && text.includes('"clear"')) {
            this.hole = null;
            this.holeKey = "";
          }
          (isView ? this.game : this.view)?.send(text);
        },
        onClose: () => {
          if (isView && this.view === socket) {
            this.view = null;
            this.game?.send('{"type":"view","connected":false}');
          } else if (!isView && this.game === socket) {
            const wasHost = this.gameIsHost;
            this.game = null;
            this.gameIsHost = false;
            this.hole = null;
            this.holeKey = "";
            // Inside Unreal's embedded WebBrowser (host=1), closing/reloading or leaving a hole clears the course without quitting Unreal.
            this.view?.send(wasHost ? '{"type":"clear"}' : '{"type":"quit"}');
          }
        },
      });
      if (!socket) return;
      if (isView) {
        this.view?.close();
        this.view = socket;
        this.error = null;
        this.game?.send('{"type":"view","connected":true}');
        if (this.hole) socket.send(JSON.stringify({ type: "hole", key: this.holeKey }));
      } else {
        this.game?.close();
        this.game = socket;
        this.gameIsHost = isHost;
        socket.send(JSON.stringify({ type: "view", connected: this.view !== null }));
      }
    });
  }

  start(webUrl?: string): boolean {
    if (webUrl) this.lastWebUrl = webUrl;
    if (this.child && this.stopping) {
      this.again = true;
      return true;
    }
    if (this.child || this.view) return true;
    const program = this.find();
    if (!program) return false;
    this.error = null;
    const args = [...program.args, `-HqPort=${this.port}`];
    const targetUrl = webUrl ?? this.lastWebUrl ?? "http://127.0.0.1:5173/?hqHost=1";
    if (hqOriginAllowed(targetUrl)) args.push(`-HqWebUrl=${targetUrl}`);
    const child = spawn(program.command, args, { stdio: "ignore" });
    this.child = child;
    const gone = (why: string | null): void => {
      if (this.child !== child) return;
      this.child = null;
      this.stopping = false;
      if (this.again) {
        this.again = false;
        this.start();
        return;
      }
      this.error = why;
      this.game?.send(JSON.stringify({ type: "exit", error: why }));
    };
    child.on("error", (e) => gone(e.message));
    child.on("exit", (code) => gone(code ? `HQ exited with code ${code}` : null));
    return true;
  }

  stop(): void {
    this.view?.send('{"type":"quit"}');
    this.hole = null;
    this.holeKey = "";
    this.again = false;
    const child = this.child;
    if (child) this.stopping = true;
    if (child) setTimeout(() => this.child === child && child.kill(), 6000).unref();
  }

  /** Answers a request under /hq/; false if it is not one. */
  handle(req: IncomingMessage, res: ServerResponse): boolean {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!url.pathname.startsWith("/hq/")) return false;
    const json = (code: number, body: unknown): void => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (!hqOriginAllowed(req.headers.origin)) {
      json(403, { ok: false });
      return true;
    }
    const what = `${req.method} ${url.pathname}`;
    if (what === "GET /hq/status") json(200, this.status());
    else if (what === "POST /hq/start") {
      const paramUrl = url.searchParams.get("webUrl") ?? undefined;
      const fallbackOrigin = req.headers.origin && hqOriginAllowed(req.headers.origin) ? `${req.headers.origin}/?hqHost=1` : undefined;
      const safeUrl = paramUrl && hqOriginAllowed(paramUrl) ? paramUrl : fallbackOrigin;
      const ok = this.start(safeUrl);
      json(ok ? 200 : 404, { ok, ...this.status() });
    } else if (what === "POST /hq/switch-to-web") {
      const asked = url.searchParams.get("url");
      const target = asked === null || asked === "" ? WEB_FALLBACK_URL : localWebUrl(asked);
      if (!target) {
        json(400, { ok: false, error: "url must be a page on this computer" });
        return true;
      }
      this.switchToWeb(target);
      json(200, { ok: true, url: target });
    } else if (what === "POST /hq/stop") {
      this.stop();
      json(200, { ok: true });
    } else if (what === "POST /hq/fullscreen") {
      const ok = this.view !== null;
      this.view?.send('{"type":"fullscreen"}');
      json(ok ? 200 : 503, { ok });
    } else if (what === "GET /hq/hole") {
      if (!this.hole) json(404, { ok: false });
      else {
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": this.hole.length, "cache-control": "no-store" });
        res.end(this.hole);
      }
    } else if (what === "POST /hq/hole") {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_HOLE) req.destroy();
        else chunks.push(c);
      });
      req.on("end", () => {
        this.hole = Buffer.concat(chunks);
        this.holeKey = url.searchParams.get("key") ?? "";
        this.view?.send(JSON.stringify({ type: "hole", key: this.holeKey }));
        json(200, { ok: true });
      });
    } else json(404, { ok: false });
    return true;
  }

  dispose(): void {
    this.view?.send('{"type":"quit"}');
    this.view?.close();
    this.game?.close();
    this.child?.kill();
  }
}
