import * as THREE from "three";

export type PbrTextureSet = {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
};

function canUseCanvas(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    const ctx = c.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function" || typeof ctx.arc !== "function") return false;
    if (typeof ctx.createLinearGradient !== "function" || typeof ctx.createRadialGradient !== "function") return false;
    const g = ctx.createLinearGradient(0, 0, 1, 1);
    return Boolean(g && typeof g.addColorStop === "function");
  } catch {
    return false;
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildCanvasTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    clamp?: boolean;
    anisotropy?: number;
  } = {},
): THREE.CanvasTexture | null {
  if (!canUseCanvas()) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  paint(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.userData.shared = true;
  tex.wrapS = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (opts.repeatX || opts.repeatY) {
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 16;
  tex.needsUpdate = true;
  return tex;
}

const setCache = new Map<string, PbrTextureSet>();
const singleCache = new Map<string, THREE.CanvasTexture>();

function getOrCreateSet(key: string, factory: () => PbrTextureSet | null): PbrTextureSet | null {
  const hit = setCache.get(key);
  if (hit) return hit;
  const built = factory();
  if (built) setCache.set(key, built);
  return built;
}

function getOrCreateSingle(key: string, factory: () => THREE.CanvasTexture | null): THREE.CanvasTexture | null {
  const hit = singleCache.get(key);
  if (hit) return hit;
  const built = factory();
  if (built) singleCache.set(key, built);
  return built;
}

/** Mowed stadium turf with alternating broad stripes, grass-blade grain, and bump depth. */
export function getStadiumTurfTextures(): PbrTextureSet | null {
  return getOrCreateSet("stadium-turf", () => {
    const map = buildCanvasTexture(512, 512, (ctx, w, h) => {
      const rand = mulberry32(4201);
      const bandH = h / 4;
      for (let i = 0; i < 4; i++) {
        const light = i % 2 === 0;
        const grad = ctx.createLinearGradient(0, i * bandH, 0, (i + 1) * bandH);
        if (light) {
          grad.addColorStop(0, "#3ea846");
          grad.addColorStop(0.5, "#46b64e");
          grad.addColorStop(1, "#3aa042");
        } else {
          grad.addColorStop(0, "#2f8a37");
          grad.addColorStop(0.5, "#34943c");
          grad.addColorStop(1, "#2c8334");
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, i * bandH, w, bandH + 1);
      }
      for (let i = 0; i < 450; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 8 + rand() * 24;
        ctx.fillStyle = rand() > 0.5 ? "rgba(110, 210, 90, 0.06)" : "rgba(20, 68, 26, 0.07)";
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineWidth = 1;
      for (let i = 0; i < 14000; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const len = 3 + rand() * 6;
        const tilt = (rand() - 0.5) * 3;
        if (rand() > 0.45) {
          ctx.strokeStyle = "rgba(" + (90 + Math.floor(rand() * 55)) + "," + (185 + Math.floor(rand() * 45)) + "," + (65 + Math.floor(rand() * 30)) + ",0.24)";
        } else {
          ctx.strokeStyle = "rgba(" + (22 + Math.floor(rand() * 25)) + "," + (82 + Math.floor(rand() * 35)) + "," + (28 + Math.floor(rand() * 18)) + ",0.26)";
        }
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + tilt, y - len);
        ctx.stroke();
      }
    });
    if (!map) return null;

    const bumpMap = buildCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rand = mulberry32(4202);
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 12000; i++) {
          const v = Math.floor(88 + rand() * 130);
          ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
          ctx.fillRect(rand() * w, rand() * h, 1.5, 4);
        }
      },
      { srgb: false },
    );
    const roughnessMap = buildCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rand = mulberry32(4203);
        const bandH = h / 4;
        for (let i = 0; i < 4; i++) {
          // Alternating mowed stripe sheen (blades angled toward vs away from light)
          ctx.fillStyle = i % 2 === 0 ? "#c8c8c8" : "#e2e2e2";
          ctx.fillRect(0, i * bandH, w, bandH + 1);
        }
        for (let i = 0; i < 5000; i++) {
          const v = 175 + Math.floor(rand() * 65);
          ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
          ctx.fillRect(rand() * w, rand() * h, 2, 4);
        }
      },
      { srgb: false },
    );
    return { map, bumpMap: bumpMap ?? undefined, roughnessMap: roughnessMap ?? undefined }; // stadium-turf
  });
}

/** Realistic scratched hockey/bandy ice with Zamboni sheen, skate arcs, and frosted patches. */
export function getIceRinkTextures(): PbrTextureSet | null {
  return getOrCreateSet("ice-rink", () => {
    const map = buildCanvasTexture(512, 512, (ctx, w, h) => {
      const rand = mulberry32(7711);
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, "#c2e3fa");
      grad.addColorStop(0.5, "#d8effd");
      grad.addColorStop(1, "#b8dcf6");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.14)" : "rgba(155,205,235,0.09)";
        ctx.fillRect((i * w) / 8, 0, w / 8, h);
      }

      for (let i = 0; i < 160; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 10 + rand() * 34;
        const rg = ctx.createRadialGradient(x, y, 1, x, y, r);
        rg.addColorStop(0, "rgba(255, 255, 255, 0.24)");
        rg.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < 420; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const rad = 18 + rand() * 68;
        const a0 = rand() * Math.PI * 2;
        const a1 = a0 + 0.25 + rand() * 0.7;
        ctx.strokeStyle = rand() > 0.35 ? "rgba(255, 255, 255, 0.62)" : "rgba(95, 162, 212, 0.42)";
        ctx.lineWidth = 0.6 + rand() * 1.1;
        ctx.beginPath();
        ctx.arc(x, y, rad, a0, a1);
        ctx.stroke();
      }
    });
    if (!map) return null;

    const roughnessMap = buildCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rand = mulberry32(7712);
        ctx.fillStyle = "rgb(38,38,38)";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 140; i++) {
          const x = rand() * w;
          const y = rand() * h;
          const r = 12 + rand() * 30;
          const rg = ctx.createRadialGradient(x, y, 2, x, y, r);
          rg.addColorStop(0, "rgba(140,140,140,0.45)");
          rg.addColorStop(1, "rgba(40,40,40,0)");
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = "rgba(180,180,180,0.55)";
        for (let i = 0; i < 360; i++) {
          const x = rand() * w;
          const y = rand() * h;
          const rad = 18 + rand() * 64;
          const a0 = rand() * Math.PI * 2;
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(x, y, rad, a0, a0 + 0.4 + rand() * 0.5);
          ctx.stroke();
        }
      },
      { srgb: false },
    );

    return { map, roughnessMap: roughnessMap ?? undefined, bumpMap: roughnessMap ?? undefined };
  });
}

/** Oiled maple bowling lane wood planks with realistic grain and glossy oil sheen. */
export function getOiledMapleTextures(): PbrTextureSet | null {
  return getOrCreateSet("oiled-maple", () => {
    const map = buildCanvasTexture(
      512,
      1024,
      (ctx, w, h) => {
        const rand = mulberry32(9901);
        const boards = 39;
        const bw = w / boards;
        for (let i = 0; i < boards; i++) {
          const tone = 195 + Math.floor((rand() - 0.5) * 34);
          const r = Math.min(248, tone + 28);
          const g = Math.min(225, tone - 8);
          const b = Math.max(78, tone - 78);
          ctx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
          ctx.fillRect(i * bw, 0, bw + 0.5, h);
          for (let s = 0; s < 14; s++) {
            const sx = i * bw + rand() * bw;
            const sy = rand() * h;
            const sh = 60 + rand() * 240;
            ctx.fillStyle = rand() > 0.5 ? "rgba(120, 68, 22, 0.14)" : "rgba(255, 232, 185, 0.16)";
            ctx.fillRect(sx, sy, 1.2, sh);
          }
          ctx.fillStyle = "rgba(88, 48, 16, 0.24)";
          ctx.fillRect(i * bw, 0, 1, h);
        }
        const oil = ctx.createLinearGradient(0, 0, w, 0);
        oil.addColorStop(0, "rgba(255, 240, 200, 0)");
        oil.addColorStop(0.3, "rgba(255, 248, 225, 0.14)");
        oil.addColorStop(0.5, "rgba(255, 252, 238, 0.2)");
        oil.addColorStop(0.7, "rgba(255, 248, 225, 0.14)");
        oil.addColorStop(1, "rgba(255, 240, 200, 0)");
        ctx.fillStyle = oil;
        ctx.fillRect(0, 0, w, h);
        const foulY = Math.floor(h * 0.87);
        ctx.fillStyle = "#171426";
        ctx.fillRect(0, foulY, w, 14);
        ctx.fillStyle = "#ff466e";
        ctx.fillRect(0, foulY + 4, w, 5);
        ctx.fillStyle = "#381f0d";
        for (let i = -3; i <= 3; i++) {
          const dx = w * 0.5 + i * 54;
          ctx.beginPath();
          ctx.arc(dx, foulY + 44, 7, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let i = -3; i <= 3; i++) {
          const ax = w * 0.5 + i * 52;
          const ay = h * 0.62 - Math.abs(i) * 18;
          ctx.fillStyle = i === 0 ? "#ff3b7f" : "#2c180b";
          ctx.beginPath();
          ctx.moveTo(ax, ay - 30);
          ctx.lineTo(ax - 12, ay + 14);
          ctx.lineTo(ax + 12, ay + 14);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = "rgba(255, 248, 220, 0.18)";
        ctx.fillRect(16, 16, w - 32, 180);
      },
      { clamp: true },
    );
    if (!map) return null;

    const roughnessMap = buildCanvasTexture(
      256,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = "rgb(48,48,48)";
        ctx.fillRect(0, 0, w, h);
        const oil = ctx.createLinearGradient(0, 0, w, 0);
        oil.addColorStop(0, "rgb(72,72,72)");
        oil.addColorStop(0.5, "rgb(26,26,26)");
        oil.addColorStop(1, "rgb(72,72,72)");
        ctx.fillStyle = oil;
        ctx.fillRect(0, h * 0.18, w, h * 0.7);
      },
      { srgb: false, clamp: true },
    );

    return { map, roughnessMap: roughnessMap ?? undefined };
  });
}

/** Sunlit Scandinavian meadow grass with wildflower hints and tactile grass bump. */
export function getMeadowGrassTextures(): PbrTextureSet | null {
  return getOrCreateSet("meadow-grass", () => {
    const map = buildCanvasTexture(512, 512, (ctx, w, h) => {
      const rand = mulberry32(5513);
      ctx.fillStyle = "#5aa446";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 380; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 14 + rand() * 44;
        ctx.fillStyle = rand() > 0.45 ? "rgba(155, 208, 86, 0.14)" : "rgba(48, 118, 42, 0.13)";
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 11000; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const len = 4 + rand() * 7;
        ctx.strokeStyle = rand() > 0.5 ? "rgba(168, 218, 92, 0.28)" : "rgba(52, 118, 42, 0.26)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 3, y - len);
        ctx.stroke();
      }
      const flowerColors = ["#fffef2", "#ffe768", "#ffd4ea", "#d8ecff"];
      for (let i = 0; i < 160; i++) {
        const x = rand() * w;
        const y = rand() * h;
        ctx.fillStyle = flowerColors[Math.floor(rand() * flowerColors.length)];
        ctx.beginPath();
        ctx.arc(x, y, 1.4 + rand() * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    if (!map) return null;

    const bumpMap = buildCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const rand = mulberry32(5514);
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 5000; i++) {
          const v = Math.floor(80 + rand() * 135);
          ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
          ctx.fillRect(rand() * w, rand() * h, 2, 4);
        }
      },
      { srgb: false },
    );
    return { map, bumpMap: bumpMap ?? undefined };
  });
}

/** Weathered rustic wood planks for fences, stables, show jumps, and barns. */
export function getRusticWoodTextures(): PbrTextureSet | null {
  return getOrCreateSet("rustic-wood", () => {
    const map = buildCanvasTexture(512, 512, (ctx, w, h) => {
      const rand = mulberry32(3108);
      const planks = 6;
      const ph = h / planks;
      for (let i = 0; i < planks; i++) {
        const y0 = i * ph;
        const base = 132 + Math.floor((rand() - 0.5) * 32);
        ctx.fillStyle = "rgb(" + (base + 24) + "," + (base - 8) + "," + (base - 44) + ")";
        ctx.fillRect(0, y0, w, ph);
        for (let g = 0; g < 38; g++) {
          const gy = y0 + rand() * ph;
          ctx.strokeStyle = rand() > 0.5 ? "rgba(70, 38, 16, 0.22)" : "rgba(218, 174, 126, 0.16)";
          ctx.lineWidth = 1 + rand() * 1.8;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.bezierCurveTo(w * 0.33, gy + (rand() - 0.5) * 7, w * 0.66, gy + (rand() - 0.5) * 7, w, gy);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(45, 24, 10, 0.55)";
        ctx.fillRect(0, y0, w, 3);
      }
    });
    if (!map) return null;

    const bumpMap = buildCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const rand = mulberry32(3109);
        ctx.fillStyle = "#888888";
        ctx.fillRect(0, 0, w, h);
        const ph = h / 6;
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = "#303030";
          ctx.fillRect(0, i * ph, w, 3);
          for (let g = 0; g < 24; g++) {
            const v = Math.floor(100 + rand() * 90);
            ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
            ctx.fillRect(0, i * ph + rand() * ph, w, 1.5);
          }
        }
      },
      { srgb: false },
    );
    return { map, bumpMap: bumpMap ?? undefined };
  });
}

/** Brushed industrial metal & riveted panels for locomotives, robots, and stadium trusses. */
export function getBrushedMetalTextures(): PbrTextureSet | null {
  return getOrCreateSet("brushed-metal", () => {
    const map = buildCanvasTexture(256, 256, (ctx, w, h) => {
      const rand = mulberry32(8821);
      ctx.fillStyle = "#b8c4d4";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const y = rand() * h;
        const v = Math.floor(155 + rand() * 75);
        ctx.fillStyle = "rgba(" + v + "," + (v + 5) + "," + (v + 12) + ",0.22)";
        ctx.fillRect(0, y, w, 1);
      }
      ctx.strokeStyle = "rgba(40, 50, 65, 0.42)";
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(235, 245, 255, 0.5)";
      for (const rx of [16, 64, 128, 192, 240]) {
        for (const ry of [14, h / 2 - 12, h / 2 + 12, h - 14]) {
          ctx.beginPath();
          ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
    if (!map) return null;

    const bumpMap = buildCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#303030";
        ctx.lineWidth = 3;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = "#d8d8d8";
        for (const rx of [16, 64, 128, 192, 240]) {
          for (const ry of [14, h / 2 - 12, h / 2 + 12, h - 14]) {
            ctx.beginPath();
            ctx.arc(rx, ry, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      },
      { srgb: false },
    );
    return { map, bumpMap: bumpMap ?? undefined };
  });
}

/** Stadium concrete / arena walkway texture. */
export function getConcreteTextures(): PbrTextureSet | null {
  return getOrCreateSet("concrete", () => {
    const map = buildCanvasTexture(256, 256, (ctx, w, h) => {
      const rand = mulberry32(6112);
      ctx.fillStyle = "#8892a0";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 4000; i++) {
        const v = Math.floor(110 + rand() * 55);
        ctx.fillStyle = "rgba(" + v + "," + (v + 2) + "," + (v + 6) + ",0.3)";
        ctx.fillRect(rand() * w, rand() * h, 2, 2);
      }
      ctx.strokeStyle = "rgba(55, 62, 74, 0.25)";
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, w - 2, h - 2);
    });
    if (!map) return null;
    return { map };
  });
}

/** Soft radial glow sprite for sun halos, floodlight flares, neon, and magic. */
export function getSoftGlowTexture(): THREE.CanvasTexture | null {
  return getOrCreateSingle("soft-glow", () =>
    buildCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.24, "rgba(255,255,255,0.72)");
        g.addColorStop(0.55, "rgba(255,255,255,0.22)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      },
      { clamp: true },
    ),
  );
}

/** Soft volumetric steam / smoke / ice-mist puff sprite. */
export function getSmokePuffTexture(): THREE.CanvasTexture | null {
  return getOrCreateSingle("smoke-puff", () =>
    buildCanvasTexture(
      128,
      128,
      (ctx) => {
        const puffs: [number, number, number][] = [
          [64, 64, 46],
          [48, 56, 32],
          [80, 58, 30],
          [60, 78, 32],
          [74, 44, 26],
        ];
        for (const [x, y, r] of puffs) {
          const g = ctx.createRadialGradient(x, y, 2, x, y, r);
          g.addColorStop(0, "rgba(255,255,255,0.52)");
          g.addColorStop(0.6, "rgba(255,255,255,0.18)");
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      { clamp: true },
    ),
  );
}

/** Crisp 4-point star sparkle sprite for strikes, goals, golden apples, and spa magic. */
export function getSparkleTexture(): THREE.CanvasTexture | null {
  return getOrCreateSingle("sparkle", () =>
    buildCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        const cx = w / 2;
        const cy = h / 2;
        const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 40);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.3, "rgba(255,255,255,0.55)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = "#ffffff";
        for (let rot = 0; rot < 2; rot++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate((rot * Math.PI) / 2);
          ctx.beginPath();
          ctx.moveTo(0, -56);
          ctx.quadraticCurveTo(6, -6, 56, 0);
          ctx.quadraticCurveTo(6, 6, 0, 56);
          ctx.quadraticCurveTo(-6, 6, -56, 0);
          ctx.quadraticCurveTo(-6, -6, 0, -56);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      },
      { clamp: true },
    ),
  );
}

/** Soft snow / confetti dot sprite. */
export function getSnowflakeTexture(): THREE.CanvasTexture | null {
  return getOrCreateSingle("snowflake", () =>
    buildCanvasTexture(
      64,
      64,
      (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2 - 2);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.55, "rgba(240,248,255,0.85)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      },
      { clamp: true },
    ),
  );
}

/** Festive stadium perimeter sponsor banner texture. */
export function getSponsorBoardTexture(variant: "football" | "bandy" | "hockey"): THREE.CanvasTexture | null {
  return getOrCreateSingle("sponsor-" + variant, () =>
    buildCanvasTexture(1024, 128, (ctx, w, h) => {
      const palettes: Record<typeof variant, [string, string, string, string[]]> = {
        football: ["#0f2c59", "#16a34a", "#facc15", ["SWINGWORLD", "GOLF ARENA", "CHAMPIONS CUP", "STRAFFSPARK"]],
        bandy: ["#0c284a", "#dc2626", "#38bdf8", ["SWINGWORLD", "BANDY ARENA", "WINTER CUP", "ISSTADION"]],
        hockey: ["#111c36", "#e11d48", "#38bdf8", ["SWINGWORLD", "HOCKEY ARENA", "POWER PLAY", "PRO RINK"]],
      };
      const [bg, accent, hi, labels] = palettes[variant];
      const segW = w / labels.length;
      for (let i = 0; i < labels.length; i++) {
        const x = i * segW;
        ctx.fillStyle = i % 2 === 0 ? bg : accent;
        ctx.fillRect(x, 0, segW, h);
        ctx.fillStyle = i % 2 === 0 ? accent : hi;
        ctx.beginPath();
        ctx.moveTo(x + 12, 0);
        ctx.lineTo(x + 34, 0);
        ctx.lineTo(x + 18, h);
        ctx.lineTo(x - 4, h);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 34px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(labels[i], x + segW * 0.54, h * 0.52);
        ctx.fillStyle = hi;
        ctx.fillRect(x, 0, segW, 6);
        ctx.fillRect(x, h - 6, segW, 6);
      }
    }),
  );
}


/** Warm groomed equestrian arena sand with fine silica grain, raked tracks & pebbles. */
export function getArenaSandTextures(): PbrTextureSet | null {
  return getOrCreateSet("arena-sand", () => {
    const map = buildCanvasTexture(512, 512, (ctx, w, h) => {
      const rand = mulberry32(4109);
      ctx.fillStyle = "#d9be8c";
      ctx.fillRect(0, 0, w, h);

      // Soft warm tonal patches
      for (let i = 0; i < 42; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 28 + rand() * 68;
        const g = ctx.createRadialGradient(x, y, 2, x, y, r);
        g.addColorStop(0, i % 2 === 0 ? "rgba(232,208,162,0.22)" : "rgba(182,148,98,0.18)");
        g.addColorStop(1, "rgba(217,190,140,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }

      // Subtle groomed arena rake grooves
      for (let y = 0; y < h; y += 8) {
        ctx.fillStyle = y % 16 === 0 ? "rgba(165,132,84,0.14)" : "rgba(248,232,196,0.12)";
        ctx.fillRect(0, y, w, 3);
      }

      // Fine sand silica grain & tiny warm pebbles
      for (let i = 0; i < 5500; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const sz = 1 + rand() * 1.8;
        const v = rand();
        ctx.fillStyle =
          v < 0.35
            ? "rgba(246,232,198,0.38)"
            : v < 0.72
              ? "rgba(168,136,88,0.32)"
              : "rgba(128,98,62,0.26)";
        ctx.fillRect(x, y, sz, sz);
      }
    });

    const bumpMap = buildCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rand = mulberry32(4110);
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 8) {
          ctx.fillStyle = y % 16 === 0 ? "rgba(105,105,105,0.4)" : "rgba(155,155,155,0.35)";
          ctx.fillRect(0, y, w, 3);
        }
        for (let i = 0; i < 4200; i++) {
          const x = rand() * w;
          const y = rand() * h;
          const b = 95 + Math.floor(rand() * 75);
          ctx.fillStyle = "rgb(" + b + "," + b + "," + b + ")";
          ctx.fillRect(x, y, 1.8, 1.8);
        }
      },
      { srgb: false },
    );

    if (!map) return null;
    return { map, ...(bumpMap ? { bumpMap } : {}) };
  });
}

/** Traditional Swedish Falu-red vertical barn plank siding with grain & seams. */
export function getFaluRedPlankTextures(): PbrTextureSet | null {
  return getOrCreateSet("falu-red-planks", () => {
    const map = buildCanvasTexture(512, 512, (ctx, w, h) => {
      const rand = mulberry32(5201);
      const planks = 12;
      const pw = w / planks;
      for (let i = 0; i < planks; i++) {
        const x = i * pw;
        const shade = Math.floor((rand() - 0.5) * 18);
        const r = Math.max(115, Math.min(182, 152 + shade));
        const g = Math.max(24, Math.min(54, 38 + Math.floor(shade * 0.35)));
        const b = Math.max(20, Math.min(48, 32 + Math.floor(shade * 0.3)));
        ctx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
        ctx.fillRect(x, 0, pw, h);

        // Vertical wood grain streaks
        for (let s = 0; s < 28; s++) {
          const gx = x + rand() * pw;
          ctx.fillStyle = rand() > 0.5 ? "rgba(62,12,10,0.16)" : "rgba(215,92,72,0.1)";
          ctx.fillRect(gx, 0, 1 + rand() * 2, h);
        }

        // Plank gap + raised batten highlight
        ctx.fillStyle = "rgba(42,8,8,0.62)";
        ctx.fillRect(x, 0, 2.5, h);
        ctx.fillStyle = "rgba(225,112,92,0.16)";
        ctx.fillRect(x + 2.5, 0, 2, h);
      }
    });

    const bumpMap = buildCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rand = mulberry32(5202);
        const planks = 12;
        const pw = w / planks;
        ctx.fillStyle = "#8c8c8c";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < planks; i++) {
          const x = i * pw;
          ctx.fillStyle = "#363636";
          ctx.fillRect(x, 0, 3, h);
          ctx.fillStyle = "#a8a8a8";
          ctx.fillRect(x + 3, 0, 3, h);
          for (let s = 0; s < 24; s++) {
            const v = 110 + Math.floor(rand() * 48);
            ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
            ctx.fillRect(x + 4 + rand() * (pw - 5), 0, 1.5, h);
          }
        }
      },
      { srgb: false },
    );

    if (!map) return null;
    return { map, ...(bumpMap ? { bumpMap } : {}) };
  });
}

/** Scandinavian white birch bark with dark horizontal lenticel bands. */
export function getBirchBarkTextures(): PbrTextureSet | null {
  return getOrCreateSet("birch-bark", () => {
    const map = buildCanvasTexture(256, 512, (ctx, w, h) => {
      const rand = mulberry32(6301);
      ctx.fillStyle = "#edeae2";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 95; i++) {
        const y = rand() * h;
        const x = rand() * w;
        const bw = 18 + rand() * 58;
        const bh = 2 + rand() * 4.5;
        ctx.fillStyle = rand() > 0.35 ? "rgba(44,40,36,0.72)" : "rgba(128,112,94,0.45)";
        ctx.fillRect(x, y, bw, bh);
      }
      // Darker gnarled base patches
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = "rgba(56,48,42,0.52)";
        ctx.fillRect(rand() * w, h * 0.78 + rand() * h * 0.22, 16 + rand() * 34, 8 + rand() * 20);
      }
    });
    if (!map) return null;
    return { map };
  });
}

/** Warm Scandinavian cobblestone courtyard & gravel texture for Pony Spa & stable yards. */
export function getStoneCourtyardTextures(): PbrTextureSet | null {
  return getOrCreateSet("stone-courtyard", () => {
    const map = buildCanvasTexture(512, 512, (ctx, w, h) => {
      const rand = mulberry32(7401);
      ctx.fillStyle = "#b8ab96";
      ctx.fillRect(0, 0, w, h);
      const rows = 10;
      const cols = 10;
      const cw = w / cols;
      const ch = h / rows;
      const tones = ["#cfc5b4", "#c3b6a2", "#d8cfc0", "#b6aa98", "#c8bca8"];
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw * 0.45);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + offset + 3;
          const y = r * ch + 3;
          const sw = cw - 6;
          const sh = ch - 6;
          ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
          ctx.beginPath();
          ctx.roundRect(x, y, sw, sh, 7);
          ctx.fill();
          ctx.strokeStyle = "rgba(92,82,68,0.48)";
          ctx.lineWidth = 2;
          ctx.stroke();
          // Warm sunlit top edge
          ctx.fillStyle = "rgba(255,248,232,0.22)";
          ctx.fillRect(x + 4, y + 2, sw - 8, 4);
        }
      }
    });

    const bumpMap = buildCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rows = 10;
        const cols = 10;
        const cw = w / cols;
        const ch = h / rows;
        ctx.fillStyle = "#3c3c3c";
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (cw * 0.45);
          for (let c = -1; c <= cols; c++) {
            ctx.fillStyle = "#b8b8b8";
            ctx.beginPath();
            ctx.roundRect(c * cw + offset + 4, r * ch + 4, cw - 8, ch - 8, 7);
            ctx.fill();
          }
        }
      },
      { srgb: false },
    );

    if (!map) return null;
    return { map, ...(bumpMap ? { bumpMap } : {}) };
  });
}

/** Lush mowed-turf grass with rich blade grain and subtle lawn mower sheen. */
export function getMowedTurfTextures(): PbrTextureSet | null {
  return getOrCreateSet("mowed-turf", () => {
    const map = buildCanvasTexture(512, 512, (ctx, w, h) => {
      const rand = mulberry32(8501);
      ctx.fillStyle = "#5ba441";
      ctx.fillRect(0, 0, w, h);

      // Subtle alternating mowed bands
      const bands = 4;
      const bw = w / bands;
      for (let i = 0; i < bands; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(132,196,86,0.22)" : "rgba(56,118,38,0.16)";
        ctx.fillRect(i * bw, 0, bw, h);
      }

      // Rich organic grass blades
      for (let i = 0; i < 6200; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const bh = 4 + rand() * 8;
        ctx.fillStyle =
          rand() < 0.45
            ? "rgba(146,204,88,0.34)"
            : rand() < 0.8
              ? "rgba(58,116,38,0.32)"
              : "rgba(202,216,104,0.22)";
        ctx.fillRect(x, y, 1.4, bh);
      }
    });

    const bumpMap = buildCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rand = mulberry32(8502);
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 4800; i++) {
          const v = 90 + Math.floor(rand() * 85);
          ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
          ctx.fillRect(rand() * w, rand() * h, 1.6, 5);
        }
      },
      { srgb: false },
    );

    if (!map) return null;
    return { map, ...(bumpMap ? { bumpMap } : {}) };
  });
}

