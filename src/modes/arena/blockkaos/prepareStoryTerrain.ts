import { loadStoryQuestProgress } from "./storyQuest";
import { installStoryTerrain, storyTerrainReady, type OpeningTerrain } from "./storyRegion1World";

/** The constructor still builds synchronously on hosts without module workers. */
export async function prepareStoryTerrain(signal: AbortSignal, progress: (step: number) => void): Promise<void> {
  if (signal.aborted || storyTerrainReady() || typeof Worker === "undefined") return;
  let worker: Worker | undefined;
  try {
    worker = new Worker(new URL("./storyTerrain.worker.ts", import.meta.url), { type: "module" });
    const job = worker;
    await new Promise<void>((resolve, reject) => {
      const stop = () => resolve();
      signal.addEventListener("abort", stop, { once: true });
      job.onerror = job.onmessageerror = reject;
      job.onmessage = ({ data }: MessageEvent<OpeningTerrain | number>) => {
        if (signal.aborted) return;
        if (typeof data === "number") return progress(data);
        installStoryTerrain(data);
        resolve();
      };
      const { tntLeft, tntRight } = loadStoryQuestProgress().region1;
      job.postMessage(tntLeft && tntRight);
    });
  } catch (error) {
    console.warn("Story terrain worker unavailable, using local builder", error);
  } finally {
    worker?.terminate();
  }
}
