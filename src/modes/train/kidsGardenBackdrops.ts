import * as THREE from "three";

export type GardenBackdrop = {
  texture: THREE.Texture;
  laneIncluded: boolean;
};
type Entry = {
  texture: THREE.Texture | null;
  laneIncluded: boolean;
  done: boolean;
};

const BASE = (import.meta.env?.BASE_URL || "/") + "kids/garden/";
const MAX_BYTES = 3_000_000;
export const gardenBackdropName = (n: number): string => "stop-" + String(n + 1).padStart(2, "0");

/** Optional rendered backdrops. Only current, next and fading textures are retained. */
export class KidsGardenBackdrops {
  private manifest: Record<string, { file: string; laneIncluded: boolean }> = {};
  private started = false;
  private disposed = false;
  private readonly entries = new Map<number, Entry>();
  private wanted = new Set<number>();

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    fetch(BASE + "index.json", { cache: "no-cache" })
      .then(async (r) => {
        if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return {};
        return await r.json() as Record<string, { file: string; laneIncluded: boolean }>;
      })
      .then((data) => {
        if (!this.disposed && data && typeof data === "object") this.manifest = data;
      })
      .catch(() => {});
  }

  get hasImages(): boolean {
    return Object.keys(this.manifest).length > 0;
  }

  get(n: number): GardenBackdrop | null {
    const e = this.entries.get(n);
    return e?.texture ? { texture: e.texture, laneIncluded: e.laneIncluded } : null;
  }

  retain(stops: number[]): void {
    this.start();
    this.wanted = new Set(stops);
    for (const [n, e] of this.entries) {
      if (!this.wanted.has(n)) {
        e.texture?.dispose();
        this.entries.delete(n);
      }
    }
    for (const n of stops) {
      if (this.entries.has(n)) continue;
      const info = this.manifest[gardenBackdropName(n)];
      if (!info || !/^stop-\d+\.webp$/.test(info.file)) continue;
      const e: Entry = { texture: null, laneIncluded: info.laneIncluded === true, done: false };
      this.entries.set(n, e);
      void this.load(n, e, info.file);
    }
  }

  private async load(n: number, e: Entry, file: string): Promise<void> {
    let url = "";
    try {
      const r = await fetch(BASE + file);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const blob = await r.blob();
      if (blob.size >= MAX_BYTES) throw new Error("image must be smaller than 3 MB");
      if (this.disposed || this.entries.get(n) !== e) return;
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (this.disposed || this.entries.get(n) !== e) return;
      const t = new THREE.Texture(image);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      e.texture = t;
      e.done = true;
    } catch (error) {
      e.done = true;
      if (!this.disposed) console.warn("Kids garden backdrop " + file + " could not be loaded", error);
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const e of this.entries.values()) e.texture?.dispose();
    this.entries.clear();
  }
}
