import { existsSync } from "node:fs";
import path from "node:path";

export function checkTargets(jobs, folder, exists = existsSync) {
  const targets = new Set();
  for (const {course, holeNum, style, views} of jobs) {
    if (!Array.isArray(views)) continue; // Dynamically selected views are checked at capture.
    for (const view of views) {
      const file = path.join(folder, `${course}_h${holeNum}_${style}_${view}.png`);
      if (targets.has(file) || exists(file) || exists(file + ".json"))
        throw new Error("Benchmark needs fresh output: " + file);
      targets.add(file);
    }
  }
}

export function materialFailure(line) {
  return /missing usage flag|failed to compile material|default material will be used in game/i.test(line);
}
