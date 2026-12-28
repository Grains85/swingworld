import { spawn, type ChildProcess } from "node:child_process";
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

export default defineConfig({
  plugins: [observerPlugin()],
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
