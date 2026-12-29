// Screen-space placement of the flag marker. AHqHud::DrawWorldMarkers uses the same rules.
// Kept free of DOM so the flyover test can check every frame.

export type HudRect = { l: number; t: number; r: number; b: number };

export type PinMarkerInput = {
  W: number;
  H: number;
  /** Projected point over the flag, as projected (mirrored here when it is behind the camera). */
  x: number;
  y: number;
  behind: boolean;
  /** Projected foot of the flagstick. */
  baseX: number;
  baseY: number;
  baseBehind: boolean;
  cardW: number;
  cardH: number;
  /** CSS pixels per design pixel (Unreal draws in backing pixels). */
  scale?: number;
  panels: readonly HudRect[];
};

export type PinPlacement = {
  mode: "above" | "below" | "arrow";
  /** Whole marker, including its pointer or arrow. */
  l: number;
  t: number;
  w: number;
  h: number;
  cardL: number;
  cardT: number;
  cardW: number;
  cardH: number;
  /** Direction to the flag, radians, screen axes (0 = right, y down). */
  angle: number;
  arrowX: number;
  arrowY: number;
};

/** Whole flight marker height as a fraction of the frame. The marker never fades out. */
export function flyoverMarkerFraction(cameraToPinM: number): number {
  const t = Math.min(1, Math.max(0, (cameraToPinM - 50) / 10));
  const near = 1 - t * t * (3 - 2 * t);
  return 0.065 + (0.04 - 0.065) * near;
}

/** The marker stays up during play and flyover; only a ball on the green close to the cup hides it. */
export function pinMarkerVisible(distanceM: number, onGreen: boolean, flyover: boolean): boolean {
  return flyover || !(onGreen && distanceM < 3.5);
}

export function overlaps(a: HudRect, b: HudRect, pad = 0): boolean {
  return a.l < b.r + pad && a.r > b.l - pad && a.t < b.b + pad && a.b > b.t - pad;
}

export function placePinMarker(p: PinMarkerInput): PinPlacement {
  const { W, H, cardW, cardH, panels } = p;
  const s = p.scale ?? 1;
  const margin = 8 * s;
  const gap = 5 * s;
  let x = Number.isFinite(p.x) ? p.x : W / 2;
  let y = Number.isFinite(p.y) ? p.y : H / 2;
  if (p.behind) {
    x = W - x;
    y = H - y;
  }
  const topIn = !p.behind && x >= 0 && x <= W && y >= 0 && y <= H;
  const baseIn = !p.baseBehind && p.baseX >= 0 && p.baseX <= W && p.baseY >= 0 && p.baseY <= H;

  const free = (l: number, t: number, w: number, h: number): boolean => {
    if (l < margin - 0.01 || t < margin - 0.01 || l + w > W - margin + 0.01 || t + h > H - margin + 0.01) return false;
    for (const o of panels) {
      if (l < o.r + gap && l + w > o.l - gap && t < o.b + gap && t + h > o.t - gap) return false;
    }
    return true;
  };

  const ptr = 22 * s;
  const attached = (mode: "above" | "below", ax: number, ay: number): PinPlacement | null => {
    const l = ax - cardW / 2;
    const h = cardH + ptr;
    const t = mode === "above" ? ay - h : ay;
    if (!free(l, t, cardW, h)) return null;
    return {
      mode, l, t, w: cardW, h,
      cardL: l, cardT: mode === "above" ? t : t + ptr, cardW, cardH,
      angle: mode === "above" ? Math.PI / 2 : -Math.PI / 2,
      arrowX: ax, arrowY: ay,
    };
  };

  if (topIn) {
    const a = attached("above", x, y);
    if (a) return a;
  }
  // Near the green the top of the flag may be above the picture: hang the card under the cup,
  // or, if the cup is lower down, point at a spot part of the way down the stick.
  if ((topIn || baseIn) && !p.baseBehind && p.baseY <= H && p.baseY >= 0) {
    if (y < 0 || y < cardH + ptr + margin + 60 * s) {
      const b = attached("below", p.baseX, p.baseY + 6 * s);
      if (b) return b;
    }
  }
  if (baseIn && !topIn) {
    // slide down the stick until the card fits above the anchor
    const ay = Math.min(p.baseY, Math.max(y, margin + cardH + ptr));
    const f = Math.abs(p.baseY - y) > 1e-6 ? (ay - y) / (p.baseY - y) : 0;
    const ax = Number.isFinite(f) ? x + (p.baseX - x) * f : p.baseX;
    const a = attached("above", ax, ay);
    if (a) return a;
  }

  const pad = 22 * s;
  const w = cardW + 2 * pad;
  const h = cardH + 2 * pad;
  const minX = margin + w / 2, maxX = Math.max(minX, W - margin - w / 2);
  const minY = margin + h / 2, maxY = Math.max(minY, H - margin - h / 2);
  const clampX = (v: number) => Math.min(maxX, Math.max(minX, v));
  const clampY = (v: number) => Math.min(maxY, Math.max(minY, v));

  let tx = x, ty = y;
  if (!topIn && baseIn) { tx = p.baseX; ty = p.baseY; }
  const edge = !topIn && !baseIn;
  let cx: number, cy: number;
  if (edge) {
    let dx = tx - W / 2, dy = ty - H / 2;
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) dy = 1;
    // intersect the ray from the middle of the screen with the inner rectangle
    const ccx = (minX + maxX) / 2, ccy = (minY + maxY) / 2;
    const hx = Math.max(0, (maxX - minX) / 2), hy = Math.max(0, (maxY - minY) / 2);
    const kx = Math.abs(dx) > 1e-9 ? hx / Math.abs(dx) : Infinity;
    const ky = Math.abs(dy) > 1e-9 ? hy / Math.abs(dy) : Infinity;
    const k = Math.min(kx, ky);
    cx = clampX(ccx + dx * k);
    cy = clampY(ccy + dy * k);
  } else {
    cx = clampX(tx);
    cy = clampY(ty - h / 2);
  }

  if (!free(cx - w / 2, cy - h / 2, w, h)) {
    let best = Infinity, bx = cx, by = cy;
    const consider = (ax: number, ay: number) => {
      const qx = clampX(ax), qy = clampY(ay);
      if (!free(qx - w / 2, qy - h / 2, w, h)) return;
      let cost = Math.hypot(qx - cx, qy - cy);
      if (edge) {
        cost += 2 * Math.min(qx - minX, maxX - qx, qy - minY, maxY - qy);
      }
      if (cost < best) { best = cost; bx = qx; by = qy; }
    };
    const xs = [cx, minX, maxX];
    const ys = [cy, minY, maxY];
    const eps = 0.1;
    for (const o of panels) {
      xs.push(o.l - gap - w / 2 - eps, o.r + gap + w / 2 + eps);
      ys.push(o.t - gap - h / 2 - eps, o.b + gap + h / 2 + eps);
    }
    for (const ax of xs) {
      consider(ax, cy);
      if (edge) { consider(ax, minY); consider(ax, maxY); }
    }
    for (const ay of ys) {
      consider(cx, ay);
      if (edge) { consider(minX, ay); consider(maxX, ay); }
    }
    if (best === Infinity) {
      for (const ax of xs) for (const ay of ys) consider(ax, ay);
    }
    if (best === Infinity) {
      for (let j = 0; j <= 12; j++) for (let i = 0; i <= 16; i++) {
        consider(minX + (maxX - minX) * i / 16, minY + (maxY - minY) * j / 12);
      }
    }
    cx = bx; cy = by;
  }

  let dx = tx - cx, dy = ty - cy;
  if (edge) {
    // Use the direction of the pin itself when the marker was moved off the ray only slightly.
    // The marker-to-pin direction is the truthful one, except straight behind the camera.
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) { dx = tx - W / 2; dy = ty - H / 2; }
  }
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) { dx = 0; dy = -1; } else { dx /= len; dy /= len; }
  const hx = cardW / 2, hy = cardH / 2;
  const reach = Math.min(Math.abs(dx) > 1e-9 ? hx / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-9 ? hy / Math.abs(dy) : Infinity);
  return {
    mode: "arrow",
    l: cx - w / 2, t: cy - h / 2, w, h,
    cardL: cx - hx, cardT: cy - hy, cardW, cardH,
    angle: Math.atan2(dy, dx),
    arrowX: cx + dx * (reach + 10 * s),
    arrowY: cy + dy * (reach + 10 * s),
  };
}
