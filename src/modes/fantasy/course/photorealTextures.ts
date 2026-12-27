import * as THREE from "three";

/**
 * High-grade procedural PBR & alpha-cutout botanical textures for Swingworld Golf.
 * All builders are headless-Node-safe (return null when document is unavailable)
 * and cached for instant hole-to-hole transitions at 60 FPS.
 */

export type LeafClusterVariant = "deciduous" | "blossom" | "tropical" | "candy" | "autumn-orange" | "autumn-gold" | "autumn-crimson" | "autumn-olive";
export type GrassTuftVariant = "grass" | "reeds" | "pastel" | "lunar" | "fescue";

const cache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  return [c, ctx];
}

function makeRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function finalizeTexture(
  key: string,
  canvas: HTMLCanvasElement,
  opts: {
    srgb?: boolean;
    repeat?: boolean;
    anisotropy?: number;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (opts.srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = opts.anisotropy ?? 8;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

// ---------------------------------------------------------------------------
// 1. Photorealistic Mowed Turf Albedo & Bump (512x512 tiled)
//    Neutral-bright (~0.92 luminance) so vertex colors tint fairway/green/rough/bunker
//    while adding crisp photographic grass-blade grain up close on the tee box!
// ---------------------------------------------------------------------------

export function getPhotorealGrassAlbedoTexture(): THREE.CanvasTexture | null {
  const key = "photoreal-grass-albedo";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(4419);

  // Neutral-bright warm grass base so vertex colors remain vibrant
  ctx.fillStyle = "#e6ebe1";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle organic turf mottling patches (wrapped across edges for seamless tiling)
  for (let i = 0; i < 160; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 16 + rng() * 44;
    const light = rng() > 0.48;
    const col = light ? "rgba(255,255,244,0.08)" : "rgba(130,148,118,0.09)";
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        if (x + ox + r < 0 || x + ox - r > 512 || y + oy + r < 0 || y + oy - r > 512) continue;
        const g = ctx.createRadialGradient(x + ox, y + oy, 1, x + ox, y + oy, r);
        g.addColorStop(0, col);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Dense individual micro-grass blades & thatch grain (14,000 crisp strokes)
  for (let i = 0; i < 14000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const len = 3 + rng() * 8;
    const ang = -Math.PI * 0.5 + (rng() - 0.5) * 1.6;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    const tone = rng();
    if (tone < 0.28) {
      ctx.strokeStyle = "rgba(115, 132, 102, 0.24)"; // shadowed blade root
    } else if (tone < 0.68) {
      ctx.strokeStyle = "rgba(218, 228, 208, 0.26)"; // mid blade
    } else if (tone < 0.90) {
      ctx.strokeStyle = "rgba(248, 255, 238, 0.30)"; // sunlit blade tip
    } else {
      ctx.strokeStyle = "rgba(232, 226, 195, 0.20)"; // tiny dry thatch fleck
    }
    ctx.lineWidth = 0.8 + rng() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
    // Wrap near borders
    if (x + dx > 512 || x + dx < 0 || y + dy > 512 || y + dy < 0) {
      const wx = ((x % 512) + 512) % 512;
      const wy = ((y % 512) + 512) % 512;
      ctx.beginPath();
      ctx.moveTo(wx - (x > 500 ? 512 : 0), wy - (y > 500 ? 512 : 0));
      ctx.lineTo(wx - (x > 500 ? 512 : 0) + dx, wy - (y > 500 ? 512 : 0) + dy);
      ctx.stroke();
    }
  }

  return finalizeTexture(key, c, { srgb: true, repeat: true, anisotropy: 8 });
}

export function getPhotorealGrassBumpTexture(): THREE.CanvasTexture | null {
  const key = "photoreal-grass-bump";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(8821);

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 16000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const len = 3 + rng() * 9;
    const ang = (rng() - 0.5) * Math.PI * 2;
    const shade = Math.floor(82 + rng() * 145);
    ctx.strokeStyle = `rgba(${shade},${shade},${shade},0.48)`;
    ctx.lineWidth = 0.8 + rng() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  return finalizeTexture(key, c, { srgb: false, repeat: true, anisotropy: 8 });
}

/**
 * Tangent-space micro-normal map for realistic golf turf & rough grass blades.
 * Gives directional sunlight crisp micro-sheen and depth across undulating fairways.
 */
export function getPhotorealGrassNormalTexture(): THREE.CanvasTexture | null {
  const key = "photoreal-grass-normal-v2";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(9931);

  const size = 512;
  const h = new Float32Array(size * size);
  for (let i = 0; i < 18000; i++) {
    const x0 = Math.floor(rng() * size);
    const y0 = Math.floor(rng() * size);
    const len = 3 + Math.floor(rng() * 7);
    const ang = -Math.PI * 0.5 + (rng() - 0.5) * 2.1;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const amp = 0.35 + rng() * 0.65;
    for (let s = 0; s < len; s++) {
      const px = ((Math.round(x0 + dx * s) % size) + size) % size;
      const py = ((Math.round(y0 + dy * s) % size) + size) % size;
      const t = 1 - s / len;
      h[py * size + px] = Math.min(1.8, h[py * size + px] + amp * (0.4 + 0.6 * t));
    }
  }

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const strength = 2.2;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const gx = (h[y * size + xp] - h[y * size + xm]) * strength;
      const gy = (h[yp * size + x] - h[ym * size + x]) * strength;
      let nx = -gx;
      let ny = -gy;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(key, c, { srgb: false, repeat: true, anisotropy: 8 });
}

// ---------------------------------------------------------------------------
// 2. Alpha-Cutout Botanical Leaf-Cluster Card (512x512)
//    Hundreds of layered organic leaves on woody twig forks — makes trees look
//    genuinely lush & photographic instead of low-poly spheres!
// ---------------------------------------------------------------------------

export function getBotanicalLeafClusterTexture(
  variant: LeafClusterVariant = "deciduous",
): THREE.CanvasTexture | null {
  const key = `botanical-leaf-${variant}`;
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(variant.split("").reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 1337));

  ctx.clearRect(0, 0, 512, 512);

  // Subtle woody twig skeleton radiating from center
  const cx = 256;
  const cy = 268;
  ctx.lineCap = "round";
  for (let b = 0; b < 9; b++) {
    const ang = -Math.PI * 0.92 + (b / 8) * Math.PI * 1.84 + (rng() - 0.5) * 0.25;
    const len = 95 + rng() * 95;
    const ex = cx + Math.cos(ang) * len;
    const ey = cy + Math.sin(ang) * len;
    ctx.strokeStyle = "#3f2e1e";
    ctx.lineWidth = 4.5 + rng() * 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(
      cx + Math.cos(ang + 0.2) * len * 0.5,
      cy + Math.sin(ang + 0.2) * len * 0.5,
      ex,
      ey,
    );
    ctx.stroke();

    // Secondary twiglets
    for (let s = 0; s < 2; s++) {
      const t = 0.45 + s * 0.3;
      const sx = cx + Math.cos(ang) * len * t;
      const sy = cy + Math.sin(ang) * len * t;
      const sang = ang + (s === 0 ? 0.55 : -0.55);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(sang) * 48, sy + Math.sin(sang) * 48);
      ctx.stroke();
    }
  }

  // Natural, desaturated photographic palettes (earthy New England / Nordic autumn woodland)
  const palettes: Record<LeafClusterVariant, string[]> = {
    deciduous: ["#142411", "#1e3618", "#2a3e22", "#395228", "#4d6631", "#61793c"],
    blossom: ["#1f4b20", "#2f6b2c", "#448938", "#65aa48", "#f7b5d0", "#ffd9ea"],
    tropical: ["#113514", "#1b4f1b", "#266b22", "#388829", "#52a332", "#74bd42"],
    candy: ["#1f5c30", "#2d783d", "#44964d", "#67b863", "#f4a7cb", "#b8ebd4"],
    // Muted burnt sienna & warm russet (zero neon orange)
    "autumn-orange": ["#27140b", "#442212", "#623218", "#7d401e", "#8e4822", "#a86034"],
    // Weathered golden ochre & dusty bronze (zero lemon yellow)
    "autumn-gold": ["#2d2310", "#4b3919", "#6e502c", "#8a6b2e", "#b38b38", "#c29e4c"],
    // Deep russet & warm chestnut-umber (zero candy crimson)
    "autumn-crimson": ["#24100c", "#3f1b13", "#5a271a", "#7a3b1e", "#8a4829", "#9c5938"],
    // Muted olive-moss & deep forest pine
    "autumn-olive": ["#142010", "#1f3018", "#2a3e22", "#3b4c25", "#4d5c2b", "#627038"],
  };
  const cols = palettes[variant];
  const isAutumnVar = variant.startsWith("autumn-") || variant === "deciduous";

  const drawLeaf = (
    x: number,
    y: number,
    len: number,
    wid: number,
    ang: number,
    fill: string,
    vein: string,
    lobed: boolean,
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (lobed) {
      ctx.moveTo(0, 0);
      ctx.lineTo(len * 0.25, -wid * 0.88);
      ctx.lineTo(len * 0.42, -wid * 0.42);
      ctx.lineTo(len * 0.68, -wid * 0.92);
      ctx.lineTo(len * 0.78, -wid * 0.35);
      ctx.lineTo(len, 0);
      ctx.lineTo(len * 0.78, wid * 0.35);
      ctx.lineTo(len * 0.68, wid * 0.92);
      ctx.lineTo(len * 0.42, wid * 0.42);
      ctx.lineTo(len * 0.25, wid * 0.88);
    } else {
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.28, -wid, len * 0.72, -wid * 0.74, len, 0);
      ctx.bezierCurveTo(len * 0.72, wid * 0.74, len * 0.28, wid, 0, 0);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = vein;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(len * 0.08, 0);
    ctx.lineTo(len * 0.84, 0);
    ctx.stroke();
    ctx.restore();
  };

  // Hundreds of smaller, crisp overlapping leaves with dark inner-canopy AO
  const leafCount = variant === "tropical" ? 290 : isAutumnVar ? 560 : 380;
  for (let i = 0; i < leafCount; i++) {
    const layer = i / leafCount;
    const clusterAngle = rng() * Math.PI * 2;
    const lobe = 0.74 + 0.20 * Math.sin(clusterAngle * 5 + 0.7) + 0.08 * Math.cos(clusterAngle * 9 - 0.4);
    const radius = Math.pow(rng(), 0.58) * 198 * lobe;
    const lx = cx + Math.cos(clusterAngle) * radius;
    const ly = cy + Math.sin(clusterAngle) * radius * 0.94;

    const len = variant === "tropical"
      ? 30 + rng() * 28
      : isAutumnVar
        ? 11 + rng() * 13
        : 18 + rng() * 18;
    const wid = len * (variant === "tropical" ? 0.34 : isAutumnVar ? 0.48 : 0.42);
    const ang = clusterAngle + (rng() - 0.5) * 2.1;

    let colorIdx: number;
    if (layer < 0.30) {
      colorIdx = rng() < 0.65 ? 0 : 1;
    } else if (layer < 0.68) {
      colorIdx = rng() < 0.5 ? 1 : 2;
    } else if (layer < 0.90) {
      colorIdx = rng() < 0.55 ? 3 : 4;
    } else {
      colorIdx = rng() < 0.6 ? 4 : 5;
    }
    if (ly < cy - 42 && colorIdx < 4 && rng() < 0.45) colorIdx++;
    if (ly > cy + 48 && colorIdx > 0 && rng() < 0.52) colorIdx--;
    if (radius < 78 && colorIdx > 1 && rng() < 0.55) colorIdx--;

    const fill = cols[Math.max(0, Math.min(cols.length - 1, colorIdx))];
    const vein = colorIdx >= 4 ? "rgba(245,236,210,0.16)" : "rgba(12,18,8,0.28)";
    drawLeaf(lx, ly, len, wid, ang, fill, vein, isAutumnVar && rng() < 0.62);
  }

  return finalizeTexture(key, c, { srgb: true, repeat: false, anisotropy: 8 });
}

// ---------------------------------------------------------------------------
// 3. Alpha-Cutout Feathered Coconut Palm Frond (512x512)
// ---------------------------------------------------------------------------

export function getPalmFrondTexture(): THREE.CanvasTexture | null {
  const key = "botanical-palm-frond";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(9091);

  ctx.clearRect(0, 0, 512, 512);

  // Central stem (rachis) from bottom-center to top-center
  const stemGrad = ctx.createLinearGradient(256, 505, 256, 20);
  stemGrad.addColorStop(0, "#4e6b24");
  stemGrad.addColorStop(0.5, "#5c8529");
  stemGrad.addColorStop(1, "#79a835");
  ctx.strokeStyle = stemGrad;
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(256, 502);
  ctx.quadraticCurveTo(260, 260, 256, 24);
  ctx.stroke();

  // 34 pairs of slender pointed serrated leaflets fanning outward
  const pairs = 34;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1); // 0 at base, 1 at tip
    const y = 478 - t * 442;
    const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const baseLen = 38 + envelope * 192;

    for (const side of [-1, 1]) {
      const len = baseLen * (0.9 + rng() * 0.18);
      const droop = 0.25 + (1 - t) * 0.35 + (rng() - 0.5) * 0.1;
      const tipX = 256 + side * Math.cos(droop) * len;
      const tipY = y - Math.sin(0.55 - droop * 0.4) * len * 0.52;
      const ctrlX = 256 + side * len * 0.52;
      const ctrlY = y - len * 0.18;

      const bright = t * 0.35 + (side > 0 ? 0.15 : 0) + rng() * 0.15;
      const fill =
        bright > 0.42
          ? "#5ca132"
          : bright > 0.26
            ? "#3f8226"
            : "#27611d";

      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(256, y + 4);
      ctx.quadraticCurveTo(ctrlX, ctrlY - 5, tipX, tipY);
      ctx.quadraticCurveTo(ctrlX, ctrlY + 6, 256, y - 4);
      ctx.closePath();
      ctx.fill();

      // Sunlit center highlight on each leaflet
      ctx.strokeStyle = "rgba(180,235,110,0.22)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(256, y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.stroke();
    }
  }

  return finalizeTexture(key, c, { srgb: true, repeat: false, anisotropy: 8 });
}

// ---------------------------------------------------------------------------
// 4. Alpha-Cutout Rough Grass Tuft & Shoreline Reeds (256x256)
// ---------------------------------------------------------------------------

export function getRoughGrassTuftTexture(
  variant: GrassTuftVariant = "grass",
): THREE.CanvasTexture | null {
  const key = `rough-grass-tuft-v2-${variant}`;
  if (cache.has(key)) return cache.get(key)!;
  const isFescue = variant === "fescue";
  const W = isFescue ? 512 : 256;
  const H = isFescue ? 512 : 256;
  const pair = makeCanvas(W, H);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(variant === "grass" ? 5111 : variant === "reeds" ? 6222 : variant === "pastel" ? 7333 : isFescue ? 9557 : 8444);

  ctx.clearRect(0, 0, W, H);

  if (isFescue) {
    // 165 delicate, ultra-fine wispy arching dry-gold fescue blades (no thick broomsticks)
    for (let i = 0; i < 165; i++) {
      const bx = 56 + rng() * 400;
      const by = 508;
      const h = 140 + Math.pow(rng(), 0.78) * 310;
      const outDir = (bx - 256) / 256;
      const lean = outDir * (65 + rng() * 115) + (rng() - 0.5) * 95;
      const droop = 18 + rng() * 48;
      const baseW = 1.6 + rng() * 2.1;

      const tipX = bx + lean;
      const tipY = by - h + droop;
      const c1x = bx + lean * 0.22;
      const c1y = by - h * 0.58;
      const c2x = bx + lean * 0.72;
      const c2y = by - h * 1.04;

      const warm = rng();
      const grad = ctx.createLinearGradient(bx, by, tipX, tipY);
      grad.addColorStop(0, "#242412");
      grad.addColorStop(0.35, warm < 0.45 ? "#4a4322" : warm < 0.8 ? "#584f29" : "#3d4620");
      grad.addColorStop(0.78, warm < 0.5 ? "#8b7a42" : "#9c894d");
      grad.addColorStop(1, warm < 0.16 ? "#c7b996" : warm < 0.26 ? "#b89da3" : "#baa76a");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx - baseW * 0.5, by);
      ctx.bezierCurveTo(c1x - baseW * 0.36, c1y, c2x - baseW * 0.14, c2y, tipX, tipY);
      ctx.bezierCurveTo(c2x + baseW * 0.14, c2y, c1x + baseW * 0.36, c1y, bx + baseW * 0.5, by);
      ctx.closePath();
      ctx.fill();

      // Delicate feathery seed-plume wisps on tallest arching stems
      if (h > 315 && rng() < 0.22) {
        ctx.strokeStyle = rng() < 0.32 ? "rgba(186, 154, 164, 0.72)" : "rgba(218, 206, 174, 0.76)";
        ctx.lineWidth = 1.1;
        for (let p = 0; p < 5; p++) {
          const t = 0.78 + p * 0.048;
          const sx = bx + lean * t;
          const sy = by - h * (0.94 + (1 - t) * 0.06) + droop * t * t;
          const side = p % 2 === 0 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + side * (4 + rng() * 6), sy - (2 + rng() * 4));
          ctx.stroke();
        }
      }
    }
    return finalizeTexture(key, c, { srgb: true, repeat: false, anisotropy: 8 });
  }

  const count = variant === "reeds" ? 54 : 68;
  for (let i = 0; i < count; i++) {
    const bx = 28 + rng() * 200;
    const by = 252;
    const h = (variant === "reeds" ? 135 : 88) + rng() * (variant === "reeds" ? 105 : 128);
    const lean = (bx - 128) * (0.28 + rng() * 0.42) + (rng() - 0.5) * 44;
    const baseW = (variant === "reeds" ? 4.2 : 3.4) + rng() * 2.8;

    const grad = ctx.createLinearGradient(bx, by, bx + lean, by - h);
    if (variant === "lunar") {
      grad.addColorStop(0, "#1c334a");
      grad.addColorStop(0.55, "#2f6e8c");
      grad.addColorStop(1, "#66e3ff");
    } else if (variant === "pastel") {
      grad.addColorStop(0, "#1d522a");
      grad.addColorStop(0.6, "#3b8c48");
      grad.addColorStop(1, rng() < 0.25 ? "#f5b5d8" : "#7acc66");
    } else if (variant === "reeds") {
      grad.addColorStop(0, "#1c3d18");
      grad.addColorStop(0.55, "#3b6c26");
      grad.addColorStop(1, rng() < 0.28 ? "#a69e54" : "#6ca138");
    } else {
      grad.addColorStop(0, "#193a14");
      grad.addColorStop(0.52, "#356b24");
      grad.addColorStop(1, rng() < 0.2 ? "#8bb844" : "#5e9933");
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - baseW * 0.5, by);
    ctx.quadraticCurveTo(bx + lean * 0.35 - baseW * 0.3, by - h * 0.55, bx + lean, by - h);
    ctx.quadraticCurveTo(bx + lean * 0.35 + baseW * 0.3, by - h * 0.55, bx + baseW * 0.5, by);
    ctx.closePath();
    ctx.fill();

    if (variant === "reeds" && h > 195 && rng() < 0.22) {
      ctx.fillStyle = "#5c3b20";
      ctx.beginPath();
      ctx.ellipse(bx + lean * 0.92, by - h + 18, 4.2, 13, Math.atan2(lean, h) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeTexture(key, c, { srgb: true, repeat: false, anisotropy: 8 });
}

// ---------------------------------------------------------------------------
// 5. Furrowed Tree Bark & Weathered Railroad-Tie Timber (Tee-Box Walls!)
// ---------------------------------------------------------------------------

export function getBarkTexture(): THREE.CanvasTexture | null {
  const key = "photoreal-bark";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(2107);

  ctx.fillStyle = "#4d3826";
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 420; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const h = 24 + rng() * 90;
    const w = 1.5 + rng() * 4.5;
    const dark = rng() < 0.52;
    ctx.fillStyle = dark ? "rgba(32,20,12,0.45)" : "rgba(116,92,68,0.28)";
    ctx.fillRect(x, y, w, h);
  }
  return finalizeTexture(key, c, { srgb: true, repeat: true, anisotropy: 4 });
}

export function getBarkBumpTexture(): THREE.CanvasTexture | null {
  const key = "photoreal-bark-bump";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(2109);

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 360; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const shade = Math.floor(40 + rng() * 180);
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.55)`;
    ctx.fillRect(x, y, 2 + rng() * 4, 30 + rng() * 95);
  }
  return finalizeTexture(key, c, { srgb: false, repeat: true, anisotropy: 4 });
}

export function getRailroadTieTimberTexture(): THREE.CanvasTexture | null {
  const key = "sw-timber-tie";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 256);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(7717);

  // Weathered silver-brown oak railroad tie base
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, "#756555");
  bg.addColorStop(0.5, "#635344");
  bg.addColorStop(1, "#4d3f33");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // Horizontal weathered grain streaks & drying cracks
  for (let i = 0; i < 520; i++) {
    const x = rng() * 512;
    const y = rng() * 256;
    const w = 36 + rng() * 170;
    const h = 1.2 + rng() * 4;
    const tone = rng();
    ctx.fillStyle =
      tone < 0.35
        ? "rgba(38,28,20,0.42)"
        : tone < 0.72
          ? "rgba(138,124,108,0.24)"
          : "rgba(92,98,64,0.16)"; // subtle weathered moss
    ctx.fillRect(x, y, w, h);
  }

  // Vertical joint seams between adjacent timber ties
  for (const jx of [128, 256, 384]) {
    ctx.fillStyle = "rgba(24,18,12,0.72)";
    ctx.fillRect(jx - 2, 0, 4, 256);
  }

  return finalizeTexture(key, c, { srgb: true, repeat: true, anisotropy: 8 });
}

export function getWaterRippleBumpTexture(): THREE.CanvasTexture | null {
  const key = "photoreal-water-bump";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(3141);

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 380; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const w = 24 + rng() * 76;
    const h = 3 + rng() * 9;
    const shade = Math.floor(105 + rng() * 110);
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.34)`;
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.5, h * 0.5, (rng() - 0.5) * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(key, c, { srgb: false, repeat: true, anisotropy: 8 });
}

// ---------------------------------------------------------------------------
// 6. Floating Yardage & Elevation Beacon (Dynamic Canvas Texture)
//    GSPro-grade: opaque obsidian card, crisp white frame, bold white distance,
//    hairline divider, coloured elevation triangle + white figure, tapered white needle!
// ---------------------------------------------------------------------------

/**
 * `distText` is the distance as it is to be read ("142m", "6,9m"); `elevText` the climb or fall
 * without its sign ("4m", "14cm"), `elevDir` which of the two it is. With `pointerUp` the card
 * hangs under its pointer, whose tip is at the top of the canvas (for a pin with no room over it).
 */
export function drawPinBeaconCanvas(
  canvas: HTMLCanvasElement,
  distText: string,
  elevDir: -1 | 0 | 1,
  elevText: string,
  accentHex = "#ff6b2b",
  pointerUp = false,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  // pointer-up: draw the pointer-down picture mirrored vertically
  if (pointerUp) {
    ctx.translate(0, H);
    ctx.scale(1, -1);
  }

  const cardX = 30;
  const cardW = W - 60;
  const cardY = 26;
  const cardH = 404;
  const r = 46;
  const border = 20;
  const ptrBase = cardY + cardH - border * 0.6;
  const ptrTip = H - 16;
  const ptrHalf = 40;

  const cardPath = (inset: number, radius: number) => {
    ctx.beginPath();
    ctx.roundRect(cardX + inset, cardY + inset, cardW - 2 * inset, cardH - 2 * inset, Math.max(2, radius));
  };
  const needlePath = () => {
    ctx.beginPath();
    ctx.moveTo(W * 0.5 - ptrHalf, ptrBase);
    ctx.lineTo(W * 0.5 + ptrHalf, ptrBase);
    ctx.lineTo(W * 0.5, ptrTip);
    ctx.closePath();
  };

  // soft outer drop shadow
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = pointerUp ? -8 : 8;
  cardPath(0, r);
  ctx.fillStyle = "#0b0f14";
  ctx.fill();
  ctx.restore();

  // crisp pure-white frame + tapered white needle growing out of it
  cardPath(0, r);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  needlePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  // solid opaque deep obsidian fill (no background bleed-through)
  cardPath(border, r - border);
  ctx.fillStyle = "#0b0f14";
  ctx.fill();

  // bold pure-white distance
  const font = (px: number, weight = 800) =>
    weight + " " + px + "px 'Avenir Next', 'Helvetica Neue', system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.font = font(132, 800);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const distRoom = cardW - 2 * border - 56;
  const distWide = ctx.measureText(distText).width;
  const distPx = distWide > distRoom ? Math.floor((132 * distRoom) / distWide) : 132;
  ctx.font = font(distPx, 800);
  ctx.fillText(distText, W * 0.5, cardY + 128);

  // subtle crisp hairline divider
  ctx.fillStyle = "rgba(255,255,255,0.20)";
  ctx.fillRect(cardX + border + 44, cardY + 236, cardW - 2 * border - 88, 5);

  // elevation: vivid emerald ▼ (downhill) / warm coral-amber ▲ (uphill) + pure-white figure
  const cy = cardY + 318;
  ctx.font = font(74, 700);
  const numW = ctx.measureText(elevText).width;
  const triW = 52;
  const gap = 20;
  const rowW = numW + (elevDir !== 0 ? triW + gap : 0);
  const left = W * 0.5 - rowW * 0.5;
  if (elevDir !== 0) {
    const up = elevDir > 0;
    const tx = left + triW * 0.5;
    ctx.fillStyle = up ? "#ff7a45" : "#22d36b";
    ctx.beginPath();
    if (up) {
      ctx.moveTo(tx - triW * 0.5, cy + 20);
      ctx.lineTo(tx + triW * 0.5, cy + 20);
      ctx.lineTo(tx, cy - 24);
    } else {
      ctx.moveTo(tx - triW * 0.5, cy - 20);
      ctx.lineTo(tx + triW * 0.5, cy - 20);
      ctx.lineTo(tx, cy + 24);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.fillText(elevText, left + (elevDir !== 0 ? triW + gap : 0), cy + 2);
  ctx.restore();
  void accentHex;
}

// ---------------------------------------------------------------------------
// 7. Turf Aim Chevrons (<<<   >>>) beside the golf ball
// ---------------------------------------------------------------------------

export function getAimChevronTexture(): THREE.CanvasTexture | null {
  const key = "sw-aim-chevrons";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 128);
  if (!pair) return null;
  const [c, ctx] = pair;

  ctx.clearRect(0, 0, 512, 128);

  const drawChevron = (x: number, dir: -1 | 1, alpha: number) => {
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(x, 26);
    ctx.lineTo(x + dir * 24, 26);
    ctx.lineTo(x + dir * 50, 64);
    ctx.lineTo(x + dir * 24, 102);
    ctx.lineTo(x, 102);
    ctx.lineTo(x + dir * 26, 64);
    ctx.closePath();
    ctx.fill();
  };

  // Left chevrons pointing left (<<<)
  drawChevron(204, -1, 0.84);
  drawChevron(148, -1, 0.58);
  drawChevron(92, -1, 0.34);

  // Right chevrons pointing right (>>>)
  drawChevron(308, 1, 0.84);
  drawChevron(364, 1, 0.58);
  drawChevron(420, 1, 0.34);

  return finalizeTexture(key, c, { srgb: true, repeat: false, anisotropy: 8 });
}

// ---------------------------------------------------------------------------
// 8. AAA Architectural & Biome Textures (Castle Masonry, Volcanic Basalt,
//    Saturn Bands/Rings, Pirate Sails, Gingerbread, Suburban Brick & Voxel PBR)
// ---------------------------------------------------------------------------

export function getStoneMasonryTexture(): THREE.CanvasTexture | null {
  const key = "stone-masonry";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(44101);

  ctx.fillStyle = "#6c7582";
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const rowH = 256 / rows;
  for (let row = 0; row < rows; row++) {
    const y = row * rowH;
    const cols = 4;
    const offset = (row % 2) * 32;
    for (let col = -1; col <= cols; col++) {
      const w = 64;
      const x = col * w + offset;
      const lum = Math.floor(172 + (rng() - 0.5) * 44);
      const warm = Math.floor((rng() - 0.4) * 14);
      ctx.fillStyle = `rgb(${lum + warm}, ${lum + Math.floor(warm * 0.5)}, ${lum - 4})`;
      ctx.fillRect(x + 2, y + 2, w - 4, rowH - 4);
      // Top bevel highlight
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(x + 2, y + 2, w - 4, 3);
      // Bottom shadow edge
      ctx.fillStyle = "rgba(24,30,40,0.32)";
      ctx.fillRect(x + 2, y + rowH - 5, w - 4, 3);
      // Subtle stone grain speckles
      for (let s = 0; s < 14; s++) {
        ctx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.12)" : "rgba(30,36,46,0.14)";
        ctx.fillRect(x + 4 + rng() * (w - 8), y + 4 + rng() * (rowH - 8), 3, 2);
      }
    }
  }
  return finalizeTexture(key, c, { srgb: true, repeat: true, anisotropy: 8 });
}

export function getVolcanicBasaltTexture(): THREE.CanvasTexture | null {
  const key = "volcanic-basalt";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(99213);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#2f2422");
  grad.addColorStop(0.55, "#231f20");
  grad.addColorStop(1, "#1c1a1c");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Craggy basalt facets
  for (let i = 0; i < 420; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const shade = Math.floor(24 + rng() * 38);
    ctx.fillStyle = `rgba(${shade + 6}, ${shade}, ${shade}, 0.55)`;
    ctx.fillRect(x, y, 4 + rng() * 14, 6 + rng() * 20);
  }
  // Glowing magma veins streaking downward from caldera
  for (let v = 0; v < 5; v++) {
    let x = 25 + v * 48 + rng() * 14;
    ctx.strokeStyle = "rgba(255, 94, 0, 0.85)";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 16; y <= 210; y += 18) {
      x += (rng() - 0.5) * 16;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 224, 102, 0.78)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  return finalizeTexture(key, c, { srgb: true, repeat: true, anisotropy: 8 });
}

export function getSaturnSurfaceTexture(): THREE.CanvasTexture | null {
  const key = "saturn-surface";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 256);
  if (!pair) return null;
  const [c, ctx] = pair;

  const bands: [number, string][] = [
    [0.0, "#7c6b58"],
    [0.12, "#c8a97e"],
    [0.24, "#e6cfa8"],
    [0.34, "#d4a86e"],
    [0.44, "#f4e1ba"],
    [0.54, "#e2be89"],
    [0.65, "#c59762"],
    [0.76, "#e8d2ac"],
    [0.88, "#ad8c67"],
    [1.0, "#6c5d4e"],
  ];
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  for (const [stop, col] of bands) g.addColorStop(stop, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle atmospheric swirl streaks
  const rng = makeRng(77331);
  for (let i = 0; i < 60; i++) {
    const y = rng() * 256;
    ctx.fillStyle = rng() > 0.5 ? "rgba(255,248,230,0.16)" : "rgba(120,76,34,0.14)";
    ctx.fillRect(0, y, 512, 2 + rng() * 4);
  }
  return finalizeTexture(key, c, { srgb: true, repeat: true, anisotropy: 8 });
}

export function getSaturnRingTexture(): THREE.CanvasTexture | null {
  const key = "saturn-rings";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 32);
  if (!pair) return null;
  const [c, ctx] = pair;

  ctx.clearRect(0, 0, 512, 32);
  for (let x = 0; x < 512; x++) {
    const u = x / 512;
    // Cassini division gap around 0.60..0.67
    let alpha = 0;
    if (u > 0.06 && u < 0.58) alpha = 0.78 * (0.65 + 0.35 * Math.sin(u * 95));
    else if (u >= 0.67 && u < 0.96) alpha = 0.68 * (0.6 + 0.4 * Math.cos(u * 110));
    const warm = Math.floor(215 + 32 * Math.sin(u * 40));
    ctx.fillStyle = `rgba(${warm}, ${Math.floor(warm * 0.89)}, ${Math.floor(warm * 0.70)}, ${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, 32);
  }
  return finalizeTexture(key, c, { srgb: true, repeat: false, anisotropy: 8 });
}

export function getPirateSailTexture(): THREE.CanvasTexture | null {
  const key = "pirate-sail";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [c, ctx] = pair;

  // Cream & crimson bold striped canvas
  const stripes = 8;
  const h = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#f8f0dc" : "#b91c1c";
    ctx.fillRect(0, i * h, 256, h);
  }
  // Subtle stitched cloth lines
  ctx.strokeStyle = "rgba(40,26,18,0.18)";
  ctx.lineWidth = 2;
  for (let x = 32; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  return finalizeTexture(key, c, { srgb: true, repeat: false, anisotropy: 8 });
}

export function getCandyGingerbreadTexture(): THREE.CanvasTexture | null {
  const key = "candy-gingerbread";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [c, ctx] = pair;

  ctx.fillStyle = "#c97a3d";
  ctx.fillRect(0, 0, 256, 256);
  // Wafer biscuit grid
  ctx.strokeStyle = "#9e5722";
  ctx.lineWidth = 4;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  // White frosting border & colorful sugar dots
  ctx.fillStyle = "#fff5fa";
  ctx.fillRect(0, 0, 256, 18);
  const dotColors = ["#f43f5e", "#38bdf8", "#facc15", "#4ade80"];
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = dotColors[i % dotColors.length];
    ctx.beginPath();
    ctx.arc(16 + i * 32, 9, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(key, c, { srgb: true, repeat: true, anisotropy: 8 });
}

export function getSuburbanBrickTexture(): THREE.CanvasTexture | null {
  const key = "suburban-brick";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(61231);

  ctx.fillStyle = "#e2ddd3";
  ctx.fillRect(0, 0, 256, 256);
  const rows = 10;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 28;
    for (let col = -1; col < 6; col++) {
      const x = col * 56 + off;
      const y = r * rowH;
      const red = Math.floor(168 + (rng() - 0.5) * 34);
      const grn = Math.floor(72 + (rng() - 0.5) * 22);
      const blu = Math.floor(58 + (rng() - 0.5) * 18);
      ctx.fillStyle = `rgb(${red}, ${grn}, ${blu})`;
      ctx.fillRect(x + 2, y + 2, 52, rowH - 4);
    }
  }
  return finalizeTexture(key, c, { srgb: true, repeat: true, anisotropy: 8 });
}

export type VoxelTexKind =
  | "grass-top"
  | "grass-side"
  | "dirt"
  | "oak-planks"
  | "oak-log"
  | "oak-leaves"
  | "cobblestone"
  | "stone-bricks"
  | "tnt"
  | "slime"
  | "runestone"
  | "lampstone"
  | "power-crystal"
  | "diamond-ore";

/**
 * Pixel-crisp 16x16 procedural block textures with NearestFilter
 * so Blockvärlden looks authentically sharp like Blockkaos with shaders on!
 */
export function getVoxelBlockTexture(kind: VoxelTexKind): THREE.CanvasTexture | null {
  const key = `voxel-block-${kind}`;
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(64, 64);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(kind.length * 997 + kind.charCodeAt(0) * 131 + kind.charCodeAt(kind.length - 1) * 37);

  const px = 4; // 16x16 grid at 4px per texel
  const fillGrid = (fn: (gx: number, gy: number) => string) => {
    for (let gy = 0; gy < 16; gy++) {
      for (let gx = 0; gx < 16; gx++) {
        ctx.fillStyle = fn(gx, gy);
        ctx.fillRect(gx * px, gy * px, px, px);
      }
    }
  };

  if (kind === "grass-top") {
    const greens = ["#59a832", "#4e9a2a", "#65b83b", "#458c24", "#6ec442"];
    fillGrid(() => greens[Math.floor(rng() * greens.length)]);
  } else if (kind === "dirt") {
    const browns = ["#865c3b", "#785032", "#946844", "#6b462b"];
    fillGrid(() => browns[Math.floor(rng() * browns.length)]);
  } else if (kind === "grass-side") {
    const greens = ["#59a832", "#4e9a2a", "#65b83b"];
    const browns = ["#865c3b", "#785032", "#946844", "#6b462b"];
    fillGrid((gx, gy) => {
      const grassDepth = 3 + ((gx * 7 + 3) % 3);
      return gy < grassDepth ? greens[Math.floor(rng() * greens.length)] : browns[Math.floor(rng() * browns.length)];
    });
  } else if (kind === "oak-planks") {
    const woods = ["#b88c52", "#aa7e46", "#c4985e", "#9c723e"];
    fillGrid((gx, gy) => {
      if (gy % 4 === 0) return "#7c582d";
      if ((gx + Math.floor(gy / 4) * 7) % 16 === 0) return "#876134";
      return woods[Math.floor(rng() * woods.length)];
    });
  } else if (kind === "oak-log") {
    const barks = ["#684c2e", "#5a4025", "#765836", "#4e361e"];
    fillGrid((gx) => (gx % 3 === 0 ? "#4a331c" : barks[Math.floor(rng() * barks.length)]));
  } else if (kind === "oak-leaves") {
    const leaves = ["#3a7f24", "#2e6b1b", "#48962e", "#255915", "#52a836"];
    fillGrid(() => leaves[Math.floor(rng() * leaves.length)]);
  } else if (kind === "cobblestone") {
    const grays = ["#7f848a", "#6b7076", "#93989e", "#5c6168", "#a2a7ad"];
    fillGrid((gx, gy) => ((gx + gy * 3) % 7 === 0 ? "#4c5056" : grays[Math.floor(rng() * grays.length)]));
  } else if (kind === "stone-bricks") {
    const stones = ["#8a9099", "#7e848d", "#959ba4", "#727881"];
    fillGrid((gx, gy) => {
      if (gy === 0 || gy === 8) return "#565b63";
      if ((gy < 8 && gx === 0) || (gy >= 8 && gx === 8)) return "#565b63";
      return stones[Math.floor(rng() * stones.length)];
    });
  } else if (kind === "tnt") {
    // a crate of dynamite: orange planks, dark corner irons and a flame on the side
    fillGrid((gx, gy) => {
      if (gx === 0 || gx === 15 || gy === 0 || gy === 15) return "#3a2c22";
      if (gy % 5 === 0) return "#b8571a";
      return rng() > 0.5 ? "#e8792a" : "#dd6d20";
    });
    const flame = ["......##......", ".....###......", ".....####.....", "....#####.#...", "...######.##..", "...########...", "..####..####..", "..###....###..", "..###....###..", "...###..###...", "....######...."];
    flame.forEach((row, y) => [...row].forEach((c, x) => {
      if (c !== "#") return;
      ctx.fillStyle = y > 5 ? "#fff0a8" : "#ffd23f";
      ctx.fillRect((x + 1) * px, (y + 2) * px, px, px);
    }));
  } else if (kind === "slime") {
    const slimes = ["#59d850", "#48c440", "#6fe866", "#39ad32"];
    fillGrid((gx, gy) => {
      if (gx === 0 || gx === 15 || gy === 0 || gy === 15) return "#7ef576";
      if (gx >= 4 && gx <= 11 && gy >= 4 && gy <= 11) return "#2f9e28";
      return slimes[Math.floor(rng() * slimes.length)];
    });
  } else if (kind === "runestone") {
    const obs = ["#2a4a50", "#355a60", "#213d43", "#3f6b70"];
    fillGrid(() => obs[Math.floor(rng() * obs.length)]);
  } else if (kind === "lampstone") {
    const glows = ["#fde047", "#facc15", "#fef08a", "#eab308", "#ca8a04"];
    fillGrid(() => glows[Math.floor(rng() * glows.length)]);
  } else if (kind === "power-crystal") {
    const blues = ["#1fa8d8", "#35c4ee", "#168ab8", "#7fe4ff"];
    fillGrid((gx, gy) => (gx === 0 || gy === 0 || gx === 15 || gy === 15 ? "#0f4a66" : blues[Math.floor(rng() * blues.length)]));
  } else {
    // diamond-ore
    const stones = ["#7e848d", "#727881", "#8a9099"];
    fillGrid((gx, gy) => {
      if ((gx === 4 && gy === 4) || (gx === 5 && gy === 4) || (gx === 10 && gy === 6) || (gx === 11 && gy === 7) || (gx === 6 && gy === 11) || (gx === 7 && gy === 11)) {
        return "#38f2ff";
      }
      return stones[Math.floor(rng() * stones.length)];
    });
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

/** Crisp industrial yellow-and-black diagonal hazard-stripe texture for Robotfabriken. */
export function getHazardStripeTexture(): THREE.CanvasTexture | null {
  const key = "hazard-stripe-v1";
  const cached = cache.get(key);
  if (cached) return cached;
  const made = makeCanvas(256, 256);
  if (!made) return null;
  const [c, ctx] = made;

  ctx.fillStyle = "#facc15";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#18181b";
  for (let i = -256; i < 512; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i - 256 + 24, 256);
    ctx.lineTo(i - 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  const rng = makeRng(909);
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.12)";
    ctx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 6, 1 + rng() * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

/** Retro-futuristic brushed steel panel texture with rivets & subtle cyan circuit traces. */
export function getBrushedMetalTexture(): THREE.CanvasTexture | null {
  const key = "brushed-metal-v1";
  const cached = cache.get(key);
  if (cached) return cached;
  const made = makeCanvas(256, 256);
  if (!made) return null;
  const [c, ctx] = made;

  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, "#cbd5e1");
  grad.addColorStop(0.5, "#94a3b8");
  grad.addColorStop(1, "#64748b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const rng = makeRng(707);
  for (let y = 0; y < 256; y += 2) {
    ctx.fillStyle = rng() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.07)";
    ctx.fillRect(0, y, 256, 1);
  }
  ctx.strokeStyle = "rgba(15,23,42,0.38)";
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.strokeRect(4, 132, 248, 120);

  ctx.strokeStyle = "rgba(6,182,212,0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(28, 64); ctx.lineTo(96, 64); ctx.lineTo(116, 44); ctx.lineTo(220, 44);
  ctx.moveTo(36, 196); ctx.lineTo(140, 196); ctx.lineTo(160, 174); ctx.lineTo(228, 174);
  ctx.stroke();

  for (const [rx, ry] of [[16,16],[240,16],[16,112],[240,112],[16,144],[240,144],[16,240],[240,240]]) {
    ctx.fillStyle = "#334155";
    ctx.beginPath(); ctx.arc(rx, ry, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath(); ctx.arc(rx - 1, ry - 1, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}


/** Painted-steel robot armour panels: seams, rivets, scuffed edges & wear (tinted by material colour). */
export function getRobotPanelTexture(): THREE.CanvasTexture | null {
  const key = "robot-panel-v1";
  const cached = cache.get(key);
  if (cached) return cached;
  const made = makeCanvas(512, 512);
  if (!made) return null;
  const [c, ctx] = made;
  const rng = makeRng(4242);
  ctx.fillStyle = "#f2f2f2";
  ctx.fillRect(0, 0, 512, 512);
  // subtle paint mottling
  for (let i = 0; i < 900; i++) {
    const v = 225 + Math.floor(rng() * 30);
    ctx.fillStyle = "rgba(" + v + "," + v + "," + v + ",0.35)";
    ctx.fillRect(rng() * 512, rng() * 512, 3 + rng() * 10, 2 + rng() * 6);
  }
  // panel seams
  const seams = [0, 170, 341];
  ctx.lineWidth = 5;
  for (const sPos of seams) {
    ctx.strokeStyle = "rgba(40,40,48,0.85)";
    ctx.beginPath(); ctx.moveTo(sPos + 2, 0); ctx.lineTo(sPos + 2, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, sPos + 2); ctx.lineTo(512, sPos + 2); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sPos + 6, 0); ctx.lineTo(sPos + 6, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, sPos + 6); ctx.lineTo(512, sPos + 6); ctx.stroke();
    ctx.lineWidth = 5;
  }
  // rivets along seams
  for (const sPos of seams) {
    for (let k = 14; k < 512; k += 28) {
      for (const [rx, ry] of [[sPos + 16, k], [k, sPos + 16]]) {
        const grd = ctx.createRadialGradient(rx - 1.5, ry - 1.5, 0.5, rx, ry, 5);
        grd.addColorStop(0, "#ffffff");
        grd.addColorStop(0.55, "#a3a3a3");
        grd.addColorStop(1, "rgba(30,30,36,0.9)");
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(rx, ry, 5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  // scratches & edge wear
  for (let i = 0; i < 140; i++) {
    const x = rng() * 512, y = rng() * 512, l = 6 + rng() * 26, a = rng() * Math.PI;
    ctx.strokeStyle = rng() > 0.5 ? "rgba(255,255,255,0.55)" : "rgba(60,60,70,0.35)";
    ctx.lineWidth = 1 + rng();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = "rgba(90,80,70," + (0.08 + rng() * 0.12) + ")";
    ctx.beginPath(); ctx.arc(rng() * 512, rng() * 512, 4 + rng() * 14, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

/** Soft radial contact-shadow blob (black centre fading to transparent) for grounding actors. */
export function getContactShadowTexture(): THREE.CanvasTexture | null {
  const key = "contact-shadow-v1";
  const cached = cache.get(key);
  if (cached) return cached;
  const made = makeCanvas(128, 128);
  if (!made) return null;
  const [c, ctx] = made;
  const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(0,0,0,0.9)");
  grd.addColorStop(0.35, "rgba(0,0,0,0.62)");
  grd.addColorStop(0.7, "rgba(0,0,0,0.2)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

/** Billowing translucent steam/cloud puff sprite. */
export function getSoftPuffTexture(): THREE.CanvasTexture | null {
  const key = "soft-puff-v1";
  const cached = cache.get(key);
  if (cached) return cached;
  const made = makeCanvas(256, 256);
  if (!made) return null;
  const [c, ctx] = made;
  const rng = makeRng(77);
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2, d = rng() * 46;
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d * 0.8;
    const r = 52 + rng() * 34;
    const grd = ctx.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
    grd.addColorStop(0, "rgba(255,255,255,0.42)");
    grd.addColorStop(0.55, "rgba(241,245,249,0.22)");
    grd.addColorStop(1, "rgba(226,232,240,0)");
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

/** Studio-style equirect reflection environment: bright sky softbox + warm horizon + dark ground, for crisp metal specular/rim. */
export function getStudioEnvTexture(): THREE.CanvasTexture | null {
  const key = "studio-env-v1";
  const cached = cache.get(key);
  if (cached) return cached;
  const made = makeCanvas(512, 256);
  if (!made) return null;
  const [c, ctx] = made;
  const grd = ctx.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, "#dbeafe");
  grd.addColorStop(0.38, "#93c5fd");
  grd.addColorStop(0.49, "#fff7ed");
  grd.addColorStop(0.53, "#4b5563");
  grd.addColorStop(1, "#1f2937");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 512, 256);
  // softbox strips for punchy rim highlights
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.fillRect(60, 40, 90, 26);
  ctx.fillRect(300, 28, 140, 18);
  ctx.fillStyle = "rgba(255,237,213,0.9)";
  ctx.fillRect(200, 96, 60, 14);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}


// ---------------------------------------------------------------------------
// 9. Photorealistic Daylight Blue Sky with Wispy High Cirrus Clouds (1024x512)
// ---------------------------------------------------------------------------

export function getRealisticSkyTexture(): THREE.CanvasTexture | null {
  const key = "realistic-daylight-cirrus-sky-v2";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(1024, 512);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(88427);

  // Equirectangular sky dome: y=0 zenith, y=256 horizon, y=512 nadir
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#2c5ca4");
  grad.addColorStop(0.18, "#4c7ec2");
  grad.addColorStop(0.34, "#74a2d8");
  grad.addColorStop(0.44, "#98bce2");
  grad.addColorStop(0.495, "#cfe1f0");
  grad.addColorStop(0.525, "#c0d3e4");
  grad.addColorStop(0.60, "#465535");
  grad.addColorStop(1.0, "#26331b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Layer 1: High-altitude silky cirrus bands
  for (let i = 0; i < 72; i++) {
    const cx = rng() * 1024;
    const cy = 62 + Math.pow(rng(), 0.78) * 168;
    const rx = 68 + rng() * 190;
    const ry = 5 + rng() * 19;
    const alpha = 0.08 + rng() * 0.18;
    const g = ctx.createRadialGradient(cx, cy, ry * 0.18, cx, cy, rx);
    g.addColorStop(0, "rgba(248, 250, 255, " + alpha.toFixed(3) + ")");
    g.addColorStop(0.5, "rgba(235, 242, 250, " + (alpha * 0.55).toFixed(3) + ")");
    g.addColorStop(1, "rgba(235, 242, 250, 0)");
    for (const ox of [-1024, 0, 1024]) {
      ctx.save();
      ctx.translate(cx + ox, cy);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Layer 2: Soft layered fair-weather cumulus banks along mid-to-low sky
  for (let i = 0; i < 24; i++) {
    const baseX = rng() * 1024;
    const baseY = 166 + rng() * 72;
    const puffs = 5 + Math.floor(rng() * 5);
    const bankSpan = 42 + rng() * 88;
    const bankAlpha = 0.22 + rng() * 0.24;
    for (let p = 0; p < puffs; p++) {
      const px = baseX + (p / (puffs - 1) - 0.5) * bankSpan + (rng() - 0.5) * 14;
      const py = baseY - Math.sin((p / Math.max(1, puffs - 1)) * Math.PI) * (8 + rng() * 14);
      const r = 14 + rng() * 24;
      for (const ox of [-1024, 0, 1024]) {
        const sg = ctx.createRadialGradient(px + ox, py + r * 0.28, r * 0.1, px + ox, py + r * 0.28, r * 1.05);
        sg.addColorStop(0, "rgba(176, 194, 216, " + (bankAlpha * 0.55).toFixed(3) + ")");
        sg.addColorStop(1, "rgba(176, 194, 216, 0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(px + ox, py + r * 0.28, r * 1.05, 0, Math.PI * 2);
        ctx.fill();
        const lg = ctx.createRadialGradient(px + ox, py - r * 0.12, r * 0.1, px + ox, py, r);
        lg.addColorStop(0, "rgba(252, 252, 255, " + bankAlpha.toFixed(3) + ")");
        lg.addColorStop(0.55, "rgba(242, 246, 252, " + (bankAlpha * 0.55).toFixed(3) + ")");
        lg.addColorStop(1, "rgba(242, 246, 252, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(px + ox, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return finalizeTexture(key, c, { srgb: true, repeat: false, anisotropy: 4 });
}
