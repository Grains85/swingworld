// One flyover planner: a C2 spline from the tee camera to a point 32 m from the pin,
// one raised-cosine speed profile, a 1 s hold, and a separately filtered look direction.
import type { FlyGround, FlyObstacle, FlyPose } from "./flyoverPath";
import { flyoverObstacles, flySurface, flyVerticalFov, flyHorizontalFov } from "./flyoverPath";

type V3 = [number, number, number];

export type PlannedFlight = {
  pos: V3[];
  dir: V3[];
  fov: number[];
  /** seconds from start until the camera reaches F, not including the hold */
  flightS: number;
  holdS: number;
  /** time the ramp down begins */
  rampDownAt: number;
  legS: number;
  cruise: number;
  length: number;
};

const H = 1 / 60;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoother = (x: number) => { const t = clamp(x, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const vlen = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const vsub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vnorm = (a: V3): V3 => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function surface(g: FlyGround, x: number, z: number): number {
  return flySurface(g, x, z);
}

/** Natural cubic spline second derivatives, with an optional clamped start derivative. */
function splineSecond(x: number[], y: number[], startDeriv: number | null): number[] {
  const n = x.length;
  const m = new Array<number>(n).fill(0);
  if (n < 3) return m;
  const h = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) h[i] = Math.max(1e-6, x[i + 1] - x[i]);
  const a = new Array<number>(n).fill(0), b = new Array<number>(n).fill(0), c = new Array<number>(n).fill(0), d = new Array<number>(n).fill(0);
  if (startDeriv === null) { b[0] = 1; }
  else {
    b[0] = 2 * h[0]; c[0] = h[0];
    d[0] = 6 * ((y[1] - y[0]) / h[0] - startDeriv);
  }
  for (let i = 1; i < n - 1; i++) {
    a[i] = h[i - 1];
    b[i] = 2 * (h[i - 1] + h[i]);
    c[i] = h[i];
    d[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]);
  }
  b[n - 1] = 1;
  for (let i = 1; i < n; i++) {
    const w = a[i] / b[i - 1];
    b[i] -= w * c[i - 1];
    d[i] -= w * d[i - 1];
  }
  m[n - 1] = d[n - 1] / b[n - 1];
  for (let i = n - 2; i >= 0; i--) m[i] = (d[i] - c[i] * m[i + 1]) / b[i];
  return m;
}

function splineEval(x: number[], y: number[], m: number[], q: number): number {
  const n = x.length;
  if (q <= x[0]) return y[0];
  if (q >= x[n - 1]) return y[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (x[mid] <= q) lo = mid; else hi = mid; }
  const h = x[hi] - x[lo];
  const A = (x[hi] - q) / h, B = (q - x[lo]) / h;
  return A * y[lo] + B * y[hi] + ((A * A * A - A) * m[lo] + (B * B * B - B) * m[hi]) * h * h / 6;
}

function corridorTop(g: FlyGround, obs: FlyObstacle[], x: number, z: number): number {
  let top = surface(g, x, z);
  for (let r = 4; r <= 12.5; r += 4) {
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      top = Math.max(top, surface(g, x + Math.cos(a) * r, z + Math.sin(a) * r));
    }
  }
  for (const o of obs) {
    if (Math.hypot(o.x - x, o.z - z) < o.r + 12.5) top = Math.max(top, o.top);
  }
  return top;
}

function centreline(g: FlyGround, ball: { x: number; z: number }): { x: number; z: number }[] {
  const S = g.samples;
  const pin = { x: g.pinPos[0], z: g.pinPos[1] };
  let best = 0, bd = Infinity;
  for (let i = 0; i < S.length; i++) {
    const d = (S[i].x - ball.x) ** 2 + (S[i].z - ball.z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const pts = [{ x: ball.x, z: ball.z }];
  for (let i = best; i < S.length; i++) pts.push({ x: S[i].x, z: S[i].z });
  pts.push(pin);
  // Drop duplicates and smooth the polyline so doglegs bend gently.
  const clean = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 1);
  for (let pass = 0; pass < 6; pass++) {
    const prev = clean.map((p) => ({ ...p }));
    for (let i = 1; i < clean.length - 1; i++) {
      clean[i] = { x: (prev[i - 1].x + 2 * prev[i].x + prev[i + 1].x) / 4, z: (prev[i - 1].z + 2 * prev[i].z + prev[i + 1].z) / 4 };
    }
  }
  return clean;
}

function alongLine(line: { x: number; z: number }[], dist: number): { x: number; z: number; tx: number; tz: number } {
  let left = dist;
  for (let i = 1; i < line.length; i++) {
    const dx = line[i].x - line[i - 1].x, dz = line[i].z - line[i - 1].z;
    const l = Math.hypot(dx, dz) || 1e-6;
    if (left <= l || i === line.length - 1) {
      const u = clamp(left / l, 0, 1);
      return { x: line[i - 1].x + dx * u, z: line[i - 1].z + dz * u, tx: dx / l, tz: dz / l };
    }
    left -= l;
  }
  const last = line[line.length - 1];
  return { x: last.x, z: last.z, tx: 0, tz: 1 };
}

function lineLength(line: { x: number; z: number }[]): number {
  let l = 0;
  for (let i = 1; i < line.length; i++) l += Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z);
  return l;
}

function blockedToPin(obs: FlyObstacle[], from: V3, pin: V3): number {
  let hits = 0;
  for (const o of obs) {
    for (let k = 1; k < 12; k++) {
      const u = k / 12;
      const x = lerp(from[0], pin[0], u), y = lerp(from[1], pin[1], u), z = lerp(from[2], pin[2], u);
      if (Math.hypot(o.x - x, o.z - z) < o.r + 1.5 && y < o.top + 1) { hits++; break; }
    }
  }
  return hits;
}

export function planFlight(start: FlyPose, g: FlyGround, ball: { x: number; z: number }, aspect = 16 / 9): PlannedFlight {
  const obs = flyoverObstacles(g);
  const pinX = g.pinPos[0], pinZ = g.pinPos[1];
  const greenY = g.sampleHeight(pinX, pinZ);
  const pin: V3 = [pinX, greenY + 1.6, pinZ];
  const line = centreline(g, ball);
  const total = lineLength(line);
  const straight = Math.hypot(start.px - pinX, start.pz - pinZ);

  const view = vnorm([start.lx - start.px, start.ly - start.py, start.lz - start.pz]);
  const p0: V3 = [start.px, start.py, start.pz];

  const controls: V3[] = [p0];
  // A short point along the tee view keeps the clamped spline from diving on a long first span.
  const lead = Math.min(22, Math.max(10, straight * 0.12));
  controls.push([p0[0] + view[0] * lead, p0[1] + view[1] * lead, p0[2] + view[2] * lead]);

  // Approach direction near the green.
  const near = alongLine(line, Math.max(0, total - 40));
  let ax = pinX - near.x, az = pinZ - near.z;
  const al = Math.hypot(ax, az) || 1;
  ax /= al; az /= al;

  const makeF = (side: number, deg: number): V3 => {
    const a = side * deg * Math.PI / 180;
    const bx = -ax, bz = -az;
    const rx = bx * Math.cos(a) - bz * Math.sin(a);
    const rz = bx * Math.sin(a) + bz * Math.cos(a);
    return [pinX + rx * 32, greenY + 11, pinZ + rz * 32];
  };
  let F = makeF(1, 25);
  let best = Infinity;
  for (const side of [-1, 1]) {
    for (const deg of [20, 25, 30]) {
      const cand = makeF(side, deg);
      const clear = cand[1] - corridorTop(g, obs, cand[0], cand[2]);
      let gap = 80;
      for (const o of obs) gap = Math.min(gap, Math.hypot(o.x - cand[0], o.z - cand[2]) - o.r);
      const score = blockedToPin(obs, cand, pin) * 20 - clear - gap * 0.15;
      if (score < best) { best = score; F = cand; }
    }
  }

  // Sideways swing spread over the last 40 % of the hole, at least 120 m, or the whole hole when short.
  const swingLen = straight < 200 ? total : Math.max(120, total * 0.4);
  const swingStart = Math.max(lead + 8, total - swingLen);
  const sideX = F[0] - pinX, sideZ = F[2] - pinZ;
  const latX = sideX - ax * (sideX * ax + sideZ * az);
  const latZ = sideZ - az * (sideX * ax + sideZ * az);
  const latLen = Math.hypot(latX, latZ) || 1;
  const lx = latX / latLen, lz = latZ / latLen;

  const step = straight < 220 ? 40 : 70;
  for (let d = Math.max(lead + 30, step); d < total - 48; d += step) {
    const q = alongLine(line, d);
    const u = d <= swingStart ? 0 : smoother((d - swingStart) / Math.max(1, (total - 32) - swingStart));
    const off = latLen * u;
    const x = q.x + lx * off, z = q.z + lz * off;
    if (Math.hypot(x - pinX, z - pinZ) < 28) continue;
    const y = corridorTop(g, obs, x, z) + 12;
    controls.push([x, Math.max(y, start.py + 2, greenY + 13), z]);
  }
  // One point before F, on the same side, still outside 28 m.
  {
    const d = Math.max(swingStart, total - 70);
    const q = alongLine(line, d);
    const u = smoother((d - swingStart) / Math.max(1, (total - 32) - swingStart));
    let x = q.x + lx * latLen * Math.max(u, 0.85);
    let z = q.z + lz * latLen * Math.max(u, 0.85);
    const rr = Math.hypot(x - pinX, z - pinZ);
    if (rr < 30) { x = pinX + (x - pinX) / (rr || 1) * 34; z = pinZ + (z - pinZ) / (rr || 1) * 34; }
    controls.push([x, Math.max(greenY + 14, corridorTop(g, obs, x, z) + 8), z]);
  }
  controls.push(F);

  // Smooth heights with a wide window, lifting neighbours rather than one point.
  for (let pass = 0; pass < 2; pass++) {
    const ys = controls.map((p) => p[1]);
    for (let i = 1; i < controls.length - 1; i++) {
      controls[i][1] = (ys[Math.max(0, i - 1)] + 2 * ys[i] + ys[Math.min(ys.length - 1, i + 1)]) / 4;
    }
  }
  controls[0] = [...p0];
  controls[controls.length - 1] = [...F];

  const build = (pts: V3[]): { pts: V3[]; cum: number[] } => {
    const u = [0];
    for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + Math.max(0.5, vlen(vsub(pts[i], pts[i - 1]))));
    const tanScale = 1;
    const mx = splineSecond(u, pts.map((p) => p[0]), view[0] * tanScale);
    const my = splineSecond(u, pts.map((p) => p[1]), view[1] * tanScale);
    const mz = splineSecond(u, pts.map((p) => p[2]), view[2] * tanScale);
    const dense: V3[] = [];
    const steps = Math.max(40, Math.ceil(u[u.length - 1] / 0.5));
    for (let i = 0; i <= steps; i++) {
      const q = u[u.length - 1] * i / steps;
      dense.push([splineEval(u, pts.map((p) => p[0]), mx, q), splineEval(u, pts.map((p) => p[1]), my, q), splineEval(u, pts.map((p) => p[2]), mz, q)]);
    }
    dense[0] = [...p0];
    dense[dense.length - 1] = [...F];
    const cum = [0];
    for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + vlen(vsub(dense[i], dense[i - 1])));
    const L = cum[cum.length - 1];
    const n = Math.max(2, Math.round(L / 0.5));
    const ds = L / n;
    const out: V3[] = [];
    let j = 0;
    for (let i = 0; i <= n; i++) {
      const d = Math.min(L, i * ds);
      while (j < cum.length - 2 && cum[j + 1] < d) j++;
      const span = cum[j + 1] - cum[j] || 1;
      const k = (d - cum[j]) / span;
      out.push([lerp(dense[j][0], dense[j + 1][0], k), lerp(dense[j][1], dense[j + 1][1], k), lerp(dense[j][2], dense[j + 1][2], k)]);
    }
    out[0] = [...p0];
    out[out.length - 1] = [...F];
    return { pts: out, cum: out.map((_, i) => i * ds) };
  };

  // Raise control points, never individual samples, then refit the C2 spline.
  for (let pass = 0; pass < (process.env.FLY_NOLIFT ? 0 : 6); pass++) {
    const probe = build(controls);
    const deficit = new Array<number>(controls.length).fill(0);
    const cumC = [0];
    for (let i = 1; i < controls.length; i++) cumC.push(cumC[i - 1] + Math.max(0.5, vlen(vsub(controls[i], controls[i - 1]))));
    let changed = false;
    for (let i = 1; i < probe.pts.length - 1; i++) {
      const q = probe.pts[i];
      const fracEnd = i / (probe.pts.length - 1);
      // The last part descends to F, whose height is fixed at 11 m above the green.
      if (fracEnd > 0.82) continue;
      if (Math.hypot(q[0] - p0[0], q[2] - p0[2]) < 14) continue;
      const need = corridorTop(g, obs, q[0], q[2]) + 12;
      if (process.env.FLY_PLAN_DEBUG && i % 40 === 0) console.log("PROBE", i, q.map(v=>+v.toFixed(1)), "need", +need.toFixed(1));
      if (q[1] + 0.05 < need) {
        changed = true;
        // nearest control point along the path
        const frac = i / (probe.pts.length - 1);
        const along = frac * cumC[cumC.length - 1];
        let ci = 1;
        while (ci < cumC.length - 2 && cumC[ci + 1] < along) ci++;
        const lift = need - q[1];
        for (let k = Math.max(1, ci - 1); k <= Math.min(controls.length - 2, ci + 2); k++) {
          deficit[k] = Math.max(deficit[k], Math.min(lift, 8));
        }
      }
    }
    if (process.env.FLY_PLAN_DEBUG) console.log("LIFTDBG", pass, deficit.map(v=>+v.toFixed(1)), controls.map(c=>c.map(v=>+v.toFixed(1))));
    for (let k = 1; k < controls.length - 1; k++) controls[k][1] += deficit[k];
    if (!changed) break;
  }
  if (process.env.FLY_PLAN_DEBUG) console.log("CTRL", JSON.stringify(controls.map(c=>c.map(v=>+v.toFixed(1)))), "view", view.map(v=>+v.toFixed(3)));
  const built = build(controls);
  const pts = built.pts;
  const ds = built.cum[1] - built.cum[0] || 0.5;
  const L = built.cum[built.cum.length - 1];

  const win = straight < 200 ? [6, 10] : straight <= 400 ? [9, 15] : straight <= 550 ? [12, 20] : [14, 24];
  const target = (win[0] + win[1]) * 0.5;

  const profile = (v: number) => {
    const trMin = Math.PI * v / (2 * 20);
    let Tr = Math.max(trMin, 1.2);
    let Td = Math.max(trMin, 1.6);
    if (v > 18) {
      const speedAt = (u: number) => v * 0.5 * (1 - Math.cos(Math.PI * u));
      const remainAt = (u: number, td: number) => v * 0.5 * (u * td - td / Math.PI * Math.sin(Math.PI * u));
      let lo = Td, hi = Math.max(Td, 48);
      for (let k = 0; k < 28; k++) {
        const mid = (lo + hi) / 2;
        let uLo = 0, uHi = 1, u = 0.5;
        for (let j = 0; j < 24; j++) {
          u = (uLo + uHi) / 2;
          if (remainAt(u, mid) > 60) uHi = u; else uLo = u;
        }
        if (remainAt(1, mid) < 60 || speedAt(u) > 18) lo = mid; else hi = mid;
      }
      Td = Math.max(Td, hi);
    }
    const rampDist = v * (Tr + Td) / 2;
    if (rampDist > L * 0.96) {
      const scale = (L * 0.96) / rampDist;
      Tr *= scale; Td *= scale;
    }
    const cruiseDist = Math.max(0, L - v * (Tr + Td) / 2);
    const T = Tr + cruiseDist / Math.max(v, 1e-3) + Td;
    return { Tr, Td, T, v };
  };

  let v = clamp(L / Math.max(1, target - 1.5), 14, 50);
  let prof = profile(v);
  for (let k = 0; k < 16; k++) {
    if (prof.T > win[1] && v < 50) v = Math.min(50, v * Math.min(1.2, prof.T / target));
    else if (prof.T < win[0] && v > 14) v = Math.max(14, v * Math.max(0.8, prof.T / target));
    else break;
    prof = profile(v);
  }

  const { Tr, Td, T } = prof;
  const flightFrames = Math.max(2, Math.round(T / H));
  const flightS = flightFrames * H;
  const holdN = Math.round(1.0 / H);

  const sOf = (t: number): number => {
    const tt = clamp(t, 0, T);
    const ramp = (tau: number, dur: number) => dur <= 1e-6 ? 0 : v * 0.5 * (tau - dur / Math.PI * Math.sin(Math.PI * tau / dur));
    if (tt <= Tr) return ramp(tt, Tr);
    const sUp = v * Tr / 2;
    if (tt <= T - Td) return sUp + v * (tt - Tr);
    const sCruise = sUp + v * Math.max(0, T - Td - Tr);
    const tau = tt - (T - Td);
    const down = Td <= 1e-6 ? 0 : v * 0.5 * (tau + Td / Math.PI * Math.sin(Math.PI * (Td - tau) / Td));
    return Math.min(L, sCruise + down);
  };

  const cubicAt = (arr: V3[], s: number, step: number): V3 => {
    const f = clamp(s / step, 0, arr.length - 1);
    const i = Math.min(arr.length - 2, Math.floor(f));
    const k = f - i;
    const a = arr[Math.max(0, i - 1)], b = arr[i], c = arr[i + 1], d = arr[Math.min(arr.length - 1, i + 2)];
    const out: V3 = [0, 0, 0];
    for (let q = 0; q < 3; q++) {
      const k2 = k * k, k3 = k2 * k;
      out[q] = 0.5 * ((2 * b[q]) + (-a[q] + c[q]) * k + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * k2 + (-a[q] + 3 * b[q] - 3 * c[q] + d[q]) * k3);
    }
    return out;
  };

  const n120 = Math.max(2, Math.round(flightS * 120));
  const raw: V3[] = [];
  const looks: V3[] = [];
  const look0: V3 = [start.lx, start.ly, start.lz];
  for (let i = 0; i <= n120; i++) {
    const t = Math.min(T, (i / n120) * T);
    const sArc = sOf(t);
    raw.push(cubicAt(pts, sArc, ds));
    const ahead = alongLine(line, Math.min(total, Math.max(0, (sArc / Math.max(L, 1)) * total + 60)));
    const lookAhead: V3 = [ahead.x, surface(g, ahead.x, ahead.z) + 1.5, ahead.z];
    const toPin = smoother((t - T * 0.55) / Math.max(0.1, T * 0.45));
    const goal: V3 = [lerp(lookAhead[0], pin[0], toPin), lerp(lookAhead[1], pin[1], toPin), lerp(lookAhead[2], pin[2], toPin)];
    const blend = smoother(t / 1.6);
    looks.push([lerp(look0[0], goal[0], blend), lerp(look0[1], goal[1], blend), lerp(look0[2], goal[2], blend)]);
  }
  raw[0] = [...p0];
  raw[raw.length - 1] = [...F];
  looks[0] = [...look0];

  const gauss = (arr: V3[], sigmaS: number): V3[] => {
    const dt = flightS / n120;
    const rad = Math.max(1, Math.ceil(sigmaS * 3 / dt));
    const ker: number[] = [];
    for (let k = -rad; k <= rad; k++) ker.push(Math.exp(-0.5 * (k * dt / sigmaS) ** 2));
    const at = (i: number): V3 => i < 0 ? arr[0] : i >= arr.length ? arr[arr.length - 1] : arr[i];
    const out: V3[] = [];
    for (let i = 0; i < arr.length; i++) {
      let sx = 0, sy = 0, sz = 0, sw = 0;
      for (let k = -rad; k <= rad; k++) {
        const q = at(i + k);
        const w = ker[k + rad];
        sx += q[0] * w; sy += q[1] * w; sz += q[2] * w; sw += w;
      }
      out.push([sx / sw, sy / sw, sz / sw]);
    }
    out[0] = [...arr[0]];
    out[out.length - 1] = [...arr[arr.length - 1]];
    return out;
  };
  const smoothPos = gauss(raw, 0.30);
  const smoothLook = gauss(looks, 0.30);
  const pinEnds = (arr: V3[], first: V3, last: V3 | null) => {
    const n = arr.length;
    const d0: V3 = [first[0] - arr[0][0], first[1] - arr[0][1], first[2] - arr[0][2]];
    const d1: V3 | null = last ? [last[0] - arr[n - 1][0], last[1] - arr[n - 1][1], last[2] - arr[n - 1][2]] : null;
    const span = Math.max(2, Math.round(0.8 * n120 / Math.max(flightS, 0.1)));
    for (let i = 0; i < n; i++) {
      const w0 = i >= span ? 0 : 0.5 * (1 + Math.cos(Math.PI * i / span));
      const w1 = (n - 1 - i) >= span ? 0 : 0.5 * (1 + Math.cos(Math.PI * (n - 1 - i) / span));
      for (let c = 0; c < 3; c++) {
        arr[i][c] += d0[c] * w0;
        if (d1) arr[i][c] += d1[c] * w1;
      }
    }
    arr[0] = [...first];
    if (last) arr[n - 1] = [...last];
  };
  pinEnds(smoothPos, p0, F);
  pinEnds(smoothLook, look0, null);

  const pos: V3[] = [];
  const dirs: V3[] = [];
  const step120 = n120 / flightFrames;
  for (let i = 0; i <= flightFrames; i++) {
    const f = Math.min(n120, i * step120);
    const i0 = Math.min(n120 - 1, Math.floor(f));
    const k = f - i0;
    const sample = (arr: V3[]): V3 => {
      const pA = arr[Math.max(0, i0 - 1)], pB = arr[i0], pC = arr[Math.min(arr.length - 1, i0 + 1)], pD = arr[Math.min(arr.length - 1, i0 + 2)];
      const o: V3 = [0, 0, 0];
      for (let q = 0; q < 3; q++) {
        const k2 = k * k, k3 = k2 * k;
        o[q] = 0.5 * ((2 * pB[q]) + (-pA[q] + pC[q]) * k + (2 * pA[q] - 5 * pB[q] + 4 * pC[q] - pD[q]) * k2 + (-pA[q] + 3 * pB[q] - 3 * pC[q] + pD[q]) * k3);
      }
      return o;
    };
    const q = Math.abs(k) < 1e-6 ? [...smoothPos[i0]] as V3 : sample(smoothPos);
    const lk = Math.abs(k) < 1e-6 ? [...smoothLook[i0]] as V3 : sample(smoothLook);
    pos.push(q);
    dirs.push(vnorm(vsub(lk, q)));
  }
  pos[0] = [...p0];
  pos[pos.length - 1] = [...F];
  dirs[0] = [...view];
  const endDir = vnorm(vsub(pin, F));
  dirs[dirs.length - 1] = endDir;
  for (let k = 0; k < holdN; k++) { pos.push([...F]); dirs.push([...endDir]); }

  const asp = aspect > 0.2 ? aspect : 16 / 9;
  const aerial = flyVerticalFov(66.5, asp);
  const green = flyVerticalFov(58, asp);
  const teeH = flyHorizontalFov(start.fov, asp);
  const short = straight < 200;
  const narrow = flyVerticalFov(teeH - 3, asp);
  const fov = pos.map((_, i) => {
    const t = Math.min(flightS, i * H);
    if (short) return lerp(start.fov, narrow, smoother(t / Math.max(3.2, flightS)));
    const up = lerp(start.fov, aerial, smoother(t / 4.0));
    return lerp(up, green, smoother((t - flightS * 0.55) / Math.max(1.2, flightS * 0.45)));
  });
  fov[0] = start.fov;

  return {
    pos, dir: dirs, fov,
    flightS, holdS: holdN * H,
    rampDownAt: Math.max(0, flightS - Td * (flightS / Math.max(T, 1e-6))),
    legS: flightS,
    cruise: v,
    length: L,
  };
}

export function slerpSafe(a: V3, b: V3, w: number): V3 {
  return vnorm([lerp(a[0], b[0], w), lerp(a[1], b[1], w), lerp(a[2], b[2], w)]);
}

export function damp(targets: V3[], dt: number, tau: number): V3[] {
  const omega = 1 / tau;
  let x: V3 = [...targets[0]];
  let vel: V3 = [0, 0, 0];
  const out: V3[] = [[...targets[0]]];
  for (let i = 1; i < targets.length; i++) {
    const target = targets[i];
    for (let k = 0; k < 3; k++) {
      vel[k] += (omega * omega * (target[k] - x[k]) - 2 * omega * vel[k]) * dt;
      x[k] += vel[k] * dt;
    }
    out.push(vnorm(x));
    x = [...out[out.length - 1]];
  }
  return out;
}

/** Ramp from one pose to another. Used by short returns and short skips. */
export function rampBetween(from: FlyPose, to: FlyPose, duration: number): FlyPose[] {
  const n = Math.max(2, Math.round(duration / H));
  const out: FlyPose[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    // smootherstep is C2 and starts and ends at rest
    const e = smoother(u);
    const px = lerp(from.px, to.px, e), py = lerp(from.py, to.py, e), pz = lerp(from.pz, to.pz, e);
    const d = vnorm([
      lerp(from.lx - from.px, to.lx - to.px, e),
      lerp(from.ly - from.py, to.ly - to.py, e),
      lerp(from.lz - from.pz, to.lz - to.pz, e),
    ]);
    out.push({ px, py, pz, lx: px + d[0] * 60, ly: py + d[1] * 60, lz: pz + d[2] * 60, fov: lerp(from.fov, to.fov, e) });
  }
  out[0] = { ...from };
  out[out.length - 1] = { ...to };
  return out;
}


