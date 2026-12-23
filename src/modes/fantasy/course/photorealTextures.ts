import * as THREE from "three";

/**
 * GSPro-grade procedural PBR & alpha-cutout botanical textures for Swingworld Golf.
 * All builders are headless-Node-safe (return null when document is unavailable)
 * and cached for instant hole-to-hole transitions at 60 FPS.
 */

export type LeafClusterVariant = "deciduous" | "blossom" | "tropical" | "candy";
export type GrassTuftVariant = "grass" | "reeds" | "pastel" | "lunar";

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

// ---------------------------------------------------------------------------
// 2. Alpha-Cutout Botanical Leaf-Cluster Card (512x512)
//    Hundreds of layered organic leaves on woody twig forks — makes trees look
//    genuinely lush & photographic like GSPro instead of low-poly spheres!
// ---------------------------------------------------------------------------

export function getBotanicalLeafClusterTexture(
  variant: LeafClusterVariant = "deciduous",
): THREE.CanvasTexture | null {
  const key = `botanical-leaf-${variant}`;
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(variant === "deciduous" ? 1337 : variant === "blossom" ? 2441 : variant === "tropical" ? 3557 : 4663);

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

  // Palette per botanical variant: [deepShadow, midDark, midBright, sunlitHighlight, accent]
  const palettes: Record<LeafClusterVariant, string[]> = {
    deciduous: ["#193a14", "#244f1c", "#326924", "#46832b", "#649e35", "#7cb63f"],
    blossom: ["#1f4b20", "#2f6b2c", "#448938", "#65aa48", "#f7b5d0", "#ffd9ea"],
    tropical: ["#113514", "#1b4f1b", "#266b22", "#388829", "#52a332", "#74bd42"],
    candy: ["#1f5c30", "#2d783d", "#44964d", "#67b863", "#f4a7cb", "#b8ebd4"],
  };
  const cols = palettes[variant];

  const drawLeaf = (
    x: number,
    y: number,
    len: number,
    wid: number,
    ang: number,
    fill: string,
    vein: string,
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(len * 0.28, -wid, len * 0.72, -wid * 0.78, len, 0);
    ctx.bezierCurveTo(len * 0.72, wid * 0.78, len * 0.28, wid, 0, 0);
    ctx.closePath();
    ctx.fill();

    // Subtle central midrib vein for botanical crispness
    ctx.strokeStyle = vein;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(len * 0.08, 0);
    ctx.lineTo(len * 0.86, 0);
    ctx.stroke();
    ctx.restore();
  };

  // Pass 1: Deep interior shadowed leaves (creates rich volume & depth)
  const leafCount = variant === "tropical" ? 290 : 340;
  for (let i = 0; i < leafCount; i++) {
    const layer = i / leafCount; // 0 = deep interior, 1 = sunlit outer tips
    // Cluster distribution with organic silhouette gaps
    const clusterAngle = rng() * Math.PI * 2;
    const lobe = 0.78 + 0.22 * Math.sin(clusterAngle * 5 + 0.7);
    const radius = Math.pow(rng(), 0.62) * 195 * lobe;
    const lx = cx + Math.cos(clusterAngle) * radius;
    const ly = cy + Math.sin(clusterAngle) * radius * 0.94;

    const len = (variant === "tropical" ? 30 : 22) + rng() * (variant === "tropical" ? 28 : 22);
    const wid = len * (variant === "tropical" ? 0.34 : 0.42);
    const ang = clusterAngle + (rng() - 0.5) * 1.45;

    let colorIdx: number;
    if (layer < 0.28) {
      colorIdx = rng() < 0.55 ? 0 : 1;
    } else if (layer < 0.65) {
      colorIdx = rng() < 0.5 ? 1 : 2;
    } else if (layer < 0.88) {
      colorIdx = rng() < 0.55 ? 3 : 4;
    } else {
      // Sunlit outer rim & occasional blossom/highlight
      colorIdx = rng() < 0.55 ? 4 : 5;
    }
    // Bias upper leaves brighter (sun from above)
    if (ly < cy - 45 && colorIdx < 3 && rng() < 0.5) colorIdx++;
    if (ly > cy + 55 && colorIdx > 1 && rng() < 0.5) colorIdx--;

    const fill = cols[Math.max(0, Math.min(cols.length - 1, colorIdx))];
    const vein = colorIdx >= 4 ? "rgba(255,255,230,0.22)" : "rgba(15,35,12,0.28)";
    drawLeaf(lx, ly, len, wid, ang, fill, vein);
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
  const key = `rough-grass-tuft-${variant}`;
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(variant === "grass" ? 5111 : variant === "reeds" ? 6222 : variant === "pastel" ? 7333 : 8444);

  ctx.clearRect(0, 0, 256, 256);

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

    // Occasional reed seed head on tall shoreline reeds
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
  const key = "gspro-timber-tie";
  if (cache.has(key)) return cache.get(key)!;
  const pair = makeCanvas(512, 256);
  if (!pair) return null;
  const [c, ctx] = pair;
  const rng = makeRng(7717);

  // Weathered silver-brown oak railroad tie base (just like GSPro Image 2)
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
// 6. GSPro Floating Yardage & Elevation Beacon (Dynamic Canvas Texture)
//    Exact visual language of GSPro Image 2: dark navy card + orange/accent border,
//    bold distance, elevation delta arrow, and bright white downward pointer!
// ---------------------------------------------------------------------------

export function drawGsproBeaconCanvas(
  canvas: HTMLCanvasElement,
  distanceM: number,
  elevDeltaM: number,
  accentHex = "#ff6b2b",
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const cardX = 56;
  const cardY = 24;
  const cardW = W - 112;
  const cardH = 340;
  const r = 18;

  // Bright luminous white downward pointer triangle underneath the card
  const ptrGrad = ctx.createLinearGradient(W * 0.5, cardY + cardH, W * 0.5, H - 18);
  ptrGrad.addColorStop(0, "rgba(255,255,255,0.98)");
  ptrGrad.addColorStop(0.65, "rgba(240,248,255,0.88)");
  ptrGrad.addColorStop(1, "rgba(255,255,255,0.12)");
  ctx.fillStyle = ptrGrad;
  ctx.beginPath();
  ctx.moveTo(W * 0.5 - 46, cardY + cardH - 4);
  ctx.lineTo(W * 0.5 + 46, cardY + cardH - 4);
  ctx.lineTo(W * 0.5, H - 18);
  ctx.closePath();
  ctx.fill();

  // Outer card glow shadow
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;

  // Rounded dark-navy top band
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, r);
  ctx.fillStyle = "#0b1a2e";
  ctx.fill();
  ctx.restore();

  // Lower elevation sub-band (slightly brighter navy)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, r);
  ctx.clip();
  ctx.fillStyle = "#122645";
  ctx.fillRect(cardX, cardY + 216, cardW, cardH - 216);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(cardX, cardY + 215, cardW, 2);
  ctx.restore();

  // Crisp GSPro orange/accent border
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.roundRect(cardX + 7, cardY + 7, cardW - 14, cardH - 14, r - 4);
  ctx.stroke();

  // Bold white distance number (e.g. "142m")
  const distText = `${Math.max(1, Math.round(distanceM))}m`;
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 132px 'Arial Narrow', 'Impact', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(distText, W * 0.5, cardY + 118);

  // Elevation delta row (▲ +4m / ▼ -3m / 0m)
  const roundedElev = Math.round(elevDeltaM);
  const elevAbs = Math.abs(roundedElev);
  const cy = cardY + 278;

  if (roundedElev !== 0) {
    const up = roundedElev > 0;
    ctx.fillStyle = up ? "#5ef2b8" : "#ff8566";
    ctx.beginPath();
    if (up) {
      ctx.moveTo(cardX + 76, cy + 16);
      ctx.lineTo(cardX + 124, cy + 16);
      ctx.lineTo(cardX + 100, cy - 18);
    } else {
      ctx.moveTo(cardX + 76, cy - 18);
      ctx.lineTo(cardX + 124, cy - 18);
      ctx.lineTo(cardX + 100, cy + 16);
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = "#e6f2ff";
  ctx.font = "800 66px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const elevLabel = roundedElev === 0 ? "0m" : `${elevAbs}m`;
  ctx.fillText(elevLabel, W * 0.5 + (roundedElev !== 0 ? 22 : 0), cy + 2);
}

// ---------------------------------------------------------------------------
// 7. GSPro Turf Aim Chevrons (<<<   >>>) beside the golf ball
// ---------------------------------------------------------------------------

export function getGsproAimChevronTexture(): THREE.CanvasTexture | null {
  const key = "gspro-aim-chevrons";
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
