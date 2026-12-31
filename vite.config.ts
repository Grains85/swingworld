import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

const OBSERVER_HEALTH = "http://127.0.0.1:8787/health";

async function observerAlreadyUp(): Promise<boolean> {
  try {
    const response = await fetch(OBSERVER_HEALTH, { signal: AbortSignal.timeout(400) });
    return response.ok;
  } catch {
    return false;
  }
}

function observerPlugin(): Plugin {
  let child: ChildProcess | null = null;
  const start = async () => {
    if (child) return;
    if (process.env.SWINGWORLD_SKIP_OBSERVER === "1") return;
    if (await observerAlreadyUp()) return;
    child = spawn(process.execPath, ["--experimental-strip-types", "server/observer.ts"], {
      stdio: "inherit",
      env: process.env,
    });
  };
  const stop = () => {
    child?.kill();
    child = null;
  };
  return {
    name: "swingworld-observer",
    configureServer() {
      void start();
    },
    configurePreviewServer() {
      void start();
    },
    closeBundle() {
      stop();
    },
    buildEnd() {
      stop();
    },
  };
}

/** Lists the optional kids Garden backdrops that are actually present in public/. */
function kidsGardenBackdropsPlugin(): Plugin {
  const index = (): string => {
    const dir = path.resolve(process.cwd(), "public/kids/garden");
    let config: { laneIncluded?: boolean; stops?: Record<string, { laneIncluded?: boolean }> } = {};
    try { config = JSON.parse(fs.readFileSync(path.join(dir, "config.json"), "utf8")); } catch { /* defaults */ }
    const out: Record<string, { file: string; laneIncluded: boolean }> = {};
    if (fs.existsSync(dir)) {
      for (const file of fs.readdirSync(dir).sort()) {
        const match = /^(stop-\d+)\.webp$/.exec(file);
        if (!match) continue;
        if (fs.statSync(path.join(dir, file)).size >= 3_000_000) {
          console.warn("Skipping kids garden backdrop " + file + ": it must be smaller than 3 MB");
          continue;
        }
        const name = match[1];
        out[name] = { file, laneIncluded: config.stops?.[name]?.laneIncluded ?? config.laneIncluded ?? false };
      }
    }
    return JSON.stringify(out);
  };
  const toyIndex = (theme: string): string => {
    const file = path.resolve(process.cwd(), "public/kids", theme, "stage.webp");
    if (!fs.existsSync(file)) return "{}";
    if (fs.statSync(file).size >= 3_000_000) {
      console.warn("Skipping kids " + theme + " backdrop: it must be smaller than 3 MB");
      return "{}";
    }
    return JSON.stringify({ file: "stage.webp", laneIncluded: true });
  };
  let isBuild = false;
  return {
    name: "kids-garden-backdrops",
    configResolved(config) { isBuild = config.command === "build"; },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || "").split("?")[0];
        const toy = /^\/kids\/(robot|crystal|bullseye)\/index\.json$/.exec(url);
        if (url !== "/kids/garden/index.json" && !toy) { next(); return; }
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-cache");
        res.end(toy ? toyIndex(toy[1]) : index());
      });
    },
    generateBundle() {
      if (isBuild) {
        this.emitFile({ type: "asset", fileName: "kids/garden/index.json", source: index() });
        for (const theme of ["robot", "crystal", "bullseye"]) {
          this.emitFile({ type: "asset", fileName: "kids/" + theme + "/index.json", source: toyIndex(theme) });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [observerPlugin(), kidsGardenBackdropsPlugin()],
  server: {
    host: "::",
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
  },
  build: {
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "vendor-three", test: /node_modules\/three\// },
            { name: "course-maps", test: /src\/modes\/fantasy\/course\/realCourses\/maps\// },
            { name: "modes-golf-realcourses", test: /src\/modes\/fantasy\/course\/realCourses\// },
            { name: "modes-golf-realistic", test: /src\/modes\/fantasy\/course\/realistic\// },
            { name: "modes-golf-course", test: /src\/modes\/fantasy\/course\// },
            { name: "modes-fantasy", test: /src\/modes\/fantasy\// },
            { name: "modes-blockkaos", test: /src\/modes\/arena\/blockkaos\// },
            { name: "modes-arena", test: /src\/modes\/(arena|dart|shooter|scifi)\// },
            { name: "modes-pony", test: /src\/modes\/pony\// },
            { name: "modes-train", test: /src\/modes\/train\// },
            { name: "core-audio", test: /src\/core\/audio/ },
          ],
        },
      },
    },
  },
});
