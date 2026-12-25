import { spawn, type ChildProcess } from "node:child_process";
import { defineConfig, type Plugin } from "vite";

function observerPlugin(): Plugin {
  let child: ChildProcess | null = null;
  const start = () => {
    if (child) return;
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
      start();
    },
    configurePreviewServer() {
      start();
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
          ],
        },
      },
    },
  },
});
