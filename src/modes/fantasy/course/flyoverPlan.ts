// One flyover planner: a C2 spline from the tee camera to a point 25 m from the pin,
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

function corridorTop(g: FlyGround, obs: FlyObstacle[], x: number, z: number, skip?: Set<FlyObstacle>): number {
  let top = surface(g, x, z);
  for (let r = 4; r <= 12.5; r += 4) {
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      top = Math.max(top, surface(g, x + Math.cos(a) * r, z + Math.sin(a) * r));
    }
  }
  for (const o of obs) {
    if (skip && skip.has(o)) continue;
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


/** Curvature-limited forward/backward speed profile, shared by the outbound flight and the short return. */
export function speedProfile(
  pts: V3[],
  ds: number,
  L: number,
  cruise: number,
  /** span: metres either side over which the tightest curvature is held and then averaged */
  limits: { lat: number; accel: number; endAccel: number; endWithin: number; span?: number },
): { v: number[]; time: number[]; T: number } {
  const n = pts.length;
  const kappa = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const d1: V3 = [(c[0] - a[0]) / (2 * ds), (c[1] - a[1]) / (2 * ds), (c[2] - a[2]) / (2 * ds)];
    const d2: V3 = [(c[0] - 2 * b[0] + a[0]) / (ds * ds), (c[1] - 2 * b[1] + a[1]) / (ds * ds), (c[2] - 2 * b[2] + a[2]) / (ds * ds)];
    const cr: V3 = [d1[1] * d2[2] - d1[2] * d2[1], d1[2] * d2[0] - d1[0] * d2[2], d1[0] * d2[1] - d1[1] * d2[0]];
    const sp = vlen(d1) || 1;
    kappa[i] = vlen(cr) / (sp * sp * sp);
  }
  if (n > 2) {
    kappa[0] = kappa[1] || 0;
    kappa[n - 1] = kappa[n - 2] || 0;
  }
  const span = Math.max(1, Math.round((limits.span ?? 15) / ds));
  const kmin = kappa.map((_, i) => {
    let m = 0;
    for (let k = Math.max(0, i - span); k <= Math.min(n - 1, i + span); k++) m = Math.max(m, kappa[k]);
    return m;
  });
  const ksmooth = kmin.map((_, i) => {
    let sum = 0, c = 0;
    for (let k = Math.max(0, i - span); k <= Math.min(n - 1, i + span); k++) { sum += kmin[k]; c++; }
    return sum / c;
  });
  const v = new Array<number>(n).fill(cruise);
  for (let i = 0; i < n; i++) {
    const cap = ksmooth[i] > 1e-6 ? Math.sqrt(limits.lat / ksmooth[i]) : cruise;
    v[i] = Math.min(cruise, cap);
  }
  v[0] = 0;
  v[n - 1] = 0;
  const atAt = (i: number) => (L - i * ds) < limits.endWithin ? limits.endAccel : limits.accel;
  for (let i = 0; i < n - 1; i++) {
    const at = atAt(i);
    v[i + 1] = Math.min(v[i + 1], Math.sqrt(v[i] * v[i] + 2 * at * ds));
  }
  for (let i = n - 1; i > 0; i--) {
    const at = atAt(i);
    v[i - 1] = Math.min(v[i - 1], Math.sqrt(v[i] * v[i] + 2 * at * ds));
  }
  const time = new Array<number>(n).fill(0);
  for (let i = 0; i < n - 1; i++) {
    const va = v[i], vb = v[i + 1];
    let dt: number;
    if (va < 1e-4 && vb < 1e-4) dt = Math.sqrt(2 * ds / Math.max(limits.endAccel, 1e-3));
    else if (va < 1e-4) dt = 2 * ds / vb;
    else if (vb < 1e-4) dt = 2 * ds / va;
    else dt = 2 * ds / (va + vb);
    time[i + 1] = time[i] + dt;
  }
  return { v, time, T: time[n - 1] };
}

export function planFlight(start: FlyPose, g: FlyGround, ball: { x: number; z: number }, aspect = 16 / 9): PlannedFlight {
  const obs = flyoverObstacles(g);
  const pinX = g.pinPos[0], pinZ = g.pinPos[1];
  const greenY = g.sampleHeight(pinX, pinZ);
  const pin: V3 = [pinX, greenY + 1.6, pinZ];
  const line = centreline(g, ball);
  const total = lineLength(line);
  const straight = Math.hypot(start.px - pinX, start.pz - pinZ);

  const viewLook = vnorm([start.lx - start.px, start.ly - start.py, start.lz - start.pz]);
  // Horizontal heading: the pitched tee view dives into the ground within the first 40 m.
  const view = vnorm([viewLook[0], 0, viewLook[2]]);
  const p0: V3 = [start.px, start.py, start.pz];

  const controls: V3[] = [p0];
  // First 40 m leave the tee straight along the view direction.
  const lead = 40;
  controls.push([p0[0] + view[0] * 18, p0[1] + view[1] * 18, p0[2] + view[2] * 18]);
  controls.push([p0[0] + view[0] * 40, p0[1] + view[1] * 40, p0[2] + view[2] * 40]);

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
    return [pinX + rx * 25, greenY + 10, pinZ + rz * 25];
  };
  // Clearance at the hold. Smaller than the en-route margin, so ground rising behind the
  // green does not push the arrival out of its 9-11 m band above the green.
  const ARRIVE_OVER = 8.25;
  const arrivalY = (q: V3) => Math.max(greenY + 10, surface(g, q[0], q[2]) + ARRIVE_OVER);
  let F = makeF(1, 25);
  let best = Infinity;
  for (const side of [-1, 1]) {
    for (const deg of [0, 20, 25, 30]) {
      const cand = makeF(side, deg);
      const clear = cand[1] - corridorTop(g, obs, cand[0], cand[2]);
      let gap = 80;
      for (const o of obs) gap = Math.min(gap, Math.hypot(o.x - cand[0], o.z - cand[2]) - o.r);
      let score = blockedToPin(obs, cand, pin) * 20 - clear - gap * 0.15;
      for (const o of obs) {
        if (o.top + 2 > cand[1] && Math.hypot(o.x - cand[0], o.z - cand[2]) < o.r + 15) score += 200;
      }
      // Ground too high here to hold both the clearance and the arrival height.
      if (arrivalY(cand) > greenY + 10.9) score += 1000;
      if (score < best) { best = score; F = cand; }
    }
  }

  {
    const lms = obs.filter((o) => o.landmark && o.top - g.sampleHeight(o.x, o.z) >= 18);
    let flank = false;
    for (let i = 0; i < lms.length && !flank; i++) {
      for (let k = i + 1; k < lms.length; k++) {
        const A = lms[i], B = lms[k];
        if (Math.hypot(A.x - B.x, A.z - B.z) > 60) continue;
        const dA = Math.hypot(A.x - pinX, A.z - pinZ), dB = Math.hypot(B.x - pinX, B.z - pinZ);
        if (dA > 70 || dB > 70) continue;
        // Opposite sides of the approach line.
        const sideA = (A.x - pinX) * (-az) - (A.z - pinZ) * (-ax);
        const sideB = (B.x - pinX) * (-az) - (B.z - pinZ) * (-ax);
        if (sideA * sideB < 0 && Math.hypot(A.x - B.x, A.z - B.z) > A.r + B.r + 8) flank = true;
      }
    }
    if (flank) F = makeF(1, 0);
  }

  // Sideways swing spread over the last 40 % of the hole, at least 120 m, or the whole hole when short.
  const swingLen = straight < 200 ? total : Math.max(120, total * 0.4);
  const swingStart = Math.max(lead + 8, total - swingLen);
  const sideX = F[0] - pinX, sideZ = F[2] - pinZ;
  const latX = sideX - ax * (sideX * ax + sideZ * az);
  const latZ = sideZ - az * (sideX * ax + sideZ * az);
  const latLen = Math.hypot(latX, latZ) || 1;
  const lx = latX / latLen, lz = latZ / latLen;

  const step = straight < 220 ? 55 : 90;
  for (let d = Math.max(lead + 30, step); d < total - 48; d += step) {
    const q = alongLine(line, d);
    const u = d <= swingStart ? 0 : smoother((d - swingStart) / Math.max(1, (total - 25) - swingStart));
    const off = latLen * u;
    const x = q.x + lx * off, z = q.z + lz * off;
    if (Math.hypot(x - pinX, z - pinZ) < 28) continue;
    const y = corridorTop(g, obs, x, z) + 12;
    controls.push([x, Math.max(y, start.py + 2, greenY + 13), z]);
  }
  // Last 60 m arrive straight into F, along the direction from the previous point to F.
  if (controls.length >= 2) {
    const prev = controls[controls.length - 1];
    const dx = F[0] - prev[0], dy = F[1] - prev[1], dz = F[2] - prev[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    if (len > 70) {
      controls.push([F[0] - dx / len * 60, F[1] - dy / len * 60, F[2] - dz / len * 60]);
    }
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

  let startRise = 0;
  const build = (pts: V3[]): { pts: V3[]; cum: number[] } => {
    const u = [0];
    for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + Math.max(0.5, vlen(vsub(pts[i], pts[i - 1]))));
    const tanScale = 1;
    const mx = splineSecond(u, pts.map((p) => p[0]), view[0] * tanScale);
    const my = splineSecond(u, pts.map((p) => p[1]), startRise);
    const mz = splineSecond(u, pts.map((p) => p[2]), view[2] * tanScale);
    const dense: V3[] = [];
    const steps = Math.max(80, Math.ceil(u[u.length - 1] / 0.1));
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

  // Cluster/plateau detours. An obstacle leaves the height requirement only if the
  // final plan path is verified to pass beside it (plan distance >= o.r + KEEP).
  const KEEP = 4;
  const OVER = 9.5;
  const MAX_OFF = 28;
  const TALL = 18;
  const MIN_GAP = 50;

  F[1] = arrivalY(F);

  const savedY0 = p0[1], savedYF = F[1];
  p0[1] = 0; F[1] = 0;
  const base = build(controls.map((c): V3 => [c[0], 0, c[2]])).pts;
  p0[1] = savedY0; F[1] = savedYF;

  const cumPlan = (p: V3[]) => {
    const c = [0];
    for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
    return c;
  };
  const baseD = cumPlan(base);
  const BD = baseD[baseD.length - 1];
  const normalAt = (i: number): [number, number] => {
    const a = base[Math.max(0, i - 30)], b = base[Math.min(base.length - 1, i + 30)];
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l];
  };
  const offLine = (x: number, z: number) => {
    let m = Infinity;
    for (let i = 1; i < line.length; i++) {
      const dx = line[i].x - line[i - 1].x, dz = line[i].z - line[i - 1].z;
      const u = clamp(((x - line[i - 1].x) * dx + (z - line[i - 1].z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      m = Math.min(m, Math.hypot(x - line[i - 1].x - dx * u, z - line[i - 1].z - dz * u));
    }
    return m;
  };
  const minDist = (p: V3[], o: FlyObstacle) => p.reduce((m, q) => Math.min(m, Math.hypot(q[0] - o.x, q[2] - o.z)), Infinity);

  type Item = { o: FlyObstacle; i: number; s: number; e: number; R: number; dist: number };
  const items: Item[] = obs
    .filter((o) => o.top - g.sampleHeight(o.x, o.z) >= TALL)
    .map((o) => {
      let i = 0, dist = Infinity;
      for (let k = 0; k < base.length; k++) {
        const q = Math.hypot(base[k][0] - o.x, base[k][2] - o.z);
        if (q < dist) { dist = q; i = k; }
      }
      const n = normalAt(i);
      const e = (o.x - base[i][0]) * n[0] + (o.z - base[i][2]) * n[1];
      return { o, i, s: baseD[i], e, R: o.r + KEEP + 0.75, dist };
    });
  const active = new Set(items.filter((it) => it.dist < it.o.r + KEEP));
  // A tall landmark flanking the arrival: keep the gap partner in the same cluster decision.
  for (const it of items) {
    if (active.has(it) || !it.o.landmark) continue;
    for (const a of active) {
      if (Math.abs(it.s - a.s) < 30 && Math.hypot(it.o.x - a.o.x, it.o.z - a.o.z) < 50) { active.add(it); break; }
    }
  }

  type Plateau = { a: number; b: number; c: number };
  const solve = (): Plateau[] => {
    const list = [...active]
      .filter((it) => it.s + it.R >= 60 && it.s <= BD - 6)
      .sort((p, q) => (p.s - p.R) - (q.s - q.R));
    const clusters: Item[][] = [];
    let end = -Infinity;
    for (const it of list) {
      if (it.s - it.R - end < MIN_GAP) clusters[clusters.length - 1].push(it);
      else clusters.push([it]);
      end = Math.max(end, it.s + it.R);
    }
    const out: Plateau[] = [];
    let prev = 0;
    for (const cluster of clusters) {
      const members = [...cluster].sort((p, q) => q.o.top - p.o.top);
      while (members.length) {
        const gaps: number[] = [];
        for (let ia = 0; ia < members.length; ia++) {
          for (let ib = ia + 1; ib < members.length; ib++) {
            const A = members[ia], B = members[ib];
            const lo = Math.min(A.e, B.e), hi = Math.max(A.e, B.e);
            const clear = hi - lo - A.R - B.R;
            if (clear > 1 && A.dist < A.o.r + KEEP + 6 && B.dist < B.o.r + KEEP + 6) gaps.push((lo + A.R + hi - B.R) / 2);
          }
        }
        const cands = [0, ...gaps, ...members.flatMap((m) => [m.e - m.R, m.e + m.R])]
          .filter((c) => !members.some((m) => c > m.e - m.R + 1e-6 && c < m.e + m.R - 1e-6));
        let pick: number | null = null, cost = Infinity;
        for (const c of cands) {
          let worst = 0;
          for (const m of members) {
            const n = normalAt(m.i);
            worst = Math.max(worst, offLine(base[m.i][0] + n[0] * c, base[m.i][2] + n[1] * c));
          }
          if (Math.abs(c) > 0.5 && worst > MAX_OFF) continue;
          const k = Math.abs(c) + 0.5 * worst + (prev * c < 0 ? 15 : 0) - (gaps.includes(c) ? 40 : 0);
          if (k < cost) { cost = k; pick = c; }
        }
        if (pick !== null) {
          out.push({
            a: Math.min(...members.map((m) => m.s - m.R)),
            b: Math.max(...members.map((m) => m.s + m.R)),
            c: pick,
          });
          prev = pick;
          break;
        }
        members.pop();
      }
    }
    return out;
  };

  const ramp = (c: number) => clamp(24 * Math.sqrt(Math.abs(c)), 60, 160);
  const offsetAt = (s: number, p: Plateau[]): number => {
    if (!p.length) return 0;
    if (s < p[0].a) {
      const s0 = Math.max(20, p[0].a - ramp(p[0].c));
      if (p[0].a - s0 < 1e-6) return p[0].c;
      return p[0].c * smoother((s - s0) / (p[0].a - s0));
    }
    for (let k = 0; k < p.length; k++) {
      const cur = p[k], next = p[k + 1];
      if (s <= cur.b) return cur.c;
      if (!next) {
        const s1 = Math.min(BD - 10, cur.b + ramp(cur.c));
        if (s1 - cur.b < 1e-6) return 0;
        return cur.c * (1 - smoother((s - cur.b) / (s1 - cur.b)));
      }
      if (s < next.a) {
        const gap = next.a - cur.b, rOut = ramp(cur.c), rIn = ramp(next.c);
        if (gap < rOut + rIn) return lerp(cur.c, next.c, smoother((s - cur.b) / gap));
        if (s < cur.b + rOut) return cur.c * (1 - smoother((s - cur.b) / rOut));
        return next.c * smoother((s - (next.a - rIn)) / rIn);
      }
    }
    return 0;
  };

  let planPts: V3[] = base;
  for (let pass = 0; pass < 4; pass++) {
    const plan = solve();
    planPts = base.map((q, i): V3 => {
      const n = normalAt(i), c = offsetAt(baseD[i], plan);
      return [q[0] + n[0] * c, 0, q[2] + n[1] * c];
    });
    let added = false;
    for (const it of items) {
      if (!active.has(it) && minDist(planPts, it.o) < it.o.r + KEEP) { active.add(it); added = true; }
    }
    if (!added) break;
  }
  const planD = cumPlan(planPts);
  const D = planD[planD.length - 1] || 1;

  // Height. No skip list: whatever the final path is not beside, it clears.
  const nH = Math.max(2, Math.round(D));
  const dd = D / nH;
  const req = new Array<number>(nH + 1).fill(-Infinity);
  let j = 0;
  for (let i = 1; i < nH; i++) {
    const d = i * dd;
    while (j < planD.length - 2 && planD[j + 1] < d) j++;
    const k = (d - planD[j]) / (planD[j + 1] - planD[j] || 1);
    const x = lerp(planPts[j][0], planPts[j + 1][0], k);
    const z = lerp(planPts[j][2], planPts[j + 1][2], k);
    if (d >= 28 && d <= D - 12) req[i] = corridorTop(g, [], x, z) + OVER;
    // Climb-out: the margin over rising ground grows from 2 m to OVER.
    else if (d >= 6 && d < 28) req[i] = surface(g, x, z) + 2 + (OVER - 2) * (d - 6) / 22;
    // Last metres into the hold: keep the clearance without lifting F.
    else if (d > D - 12 && d < D - 1) req[i] = surface(g, x, z) + ARRIVE_OVER - 0.05;
    if (d > 8 && d < D - 4) {
      for (const o of obs) {
        if (Math.hypot(o.x - x, o.z - z) < o.r + KEEP - 0.25) req[i] = Math.max(req[i], o.top + OVER);
      }
    }
  }
  const RAD = Math.round(36 / dd);
  const radAt = (i: number) => Math.min(RAD, Math.floor(i / 3), Math.floor((nH - i) / 3));
  const dil = new Array<number>(nH + 1).fill(-Infinity);
  for (let i = 0; i <= nH; i++) {
    if (req[i] === -Infinity) continue;
    const r = radAt(i);
    for (let k = Math.max(0, i - r); k <= Math.min(nH, i + r); k++) dil[k] = Math.max(dil[k], req[i]);
  }
  dil[0] = p0[1];
  dil[nH] = F[1];
  const hull: number[] = [];
  for (let i = 0; i <= nH; i++) {
    if (dil[i] === -Infinity) continue;
    while (hull.length >= 2) {
      const a = hull[hull.length - 2], b = hull[hull.length - 1];
      if ((b - a) * (dil[i] - dil[a]) - (dil[b] - dil[a]) * (i - a) >= -1e-9) hull.pop();
      else break;
    }
    hull.push(i);
  }
  const env = new Array<number>(nH + 1).fill(p0[1]);
  for (let h = 1; h < hull.length; h++) {
    const a = hull[h - 1], b = hull[h];
    for (let i = a; i <= b; i++) env[i] = lerp(dil[a], dil[b], (i - a) / (b - a || 1));
  }
  // Lift the middle of the route without changing the endpoints or decreasing
  // obstacle clearance. A broad arch keeps the extra curvature low.
  const lift = 11 * smoother((D - 140) / 180);
  const yOfD = env.map((y, i) => {
    const r = radAt(i);
    if (r < 1) return y;
    let sum = 0, ws = 0;
    for (let k = -r; k <= r; k++) {
      const w = Math.exp(-0.5 * (3 * k / r) ** 2);
      sum += env[i + k] * w; ws += w;
    }
    return sum / ws + lift * Math.sin(Math.PI * i / nH);
  });
  yOfD[0] = p0[1];
  yOfD[nH] = F[1];

  const yAtPlan = (d: number): number => {
    const f = clamp(d / dd, 0, nH);
    const i = Math.min(nH - 1, Math.floor(f)), k = f - i;
    // Catmull-Rom: linear steps on this 1 m grid read as false curvature in the speed profile.
    const b = yOfD[i], c = yOfD[i + 1];
    const a = i > 0 ? yOfD[i - 1] : 2 * b - c, e = i + 2 <= nH ? yOfD[i + 2] : 2 * c - b;
    return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - e + k * (3 * (b - c) + e - a)));
  };

  // 3D curve, then resample by 3D arc length at 0.5 m.
  const curve: V3[] = planPts.map((q, i) => [q[0], yAtPlan(planD[i]), q[2]]);
  curve[0] = [...p0];
  curve[curve.length - 1] = [...F];
  const cum3 = [0];
  for (let i = 1; i < curve.length; i++) cum3.push(cum3[i - 1] + vlen(vsub(curve[i], curve[i - 1])));
  const L3 = cum3[cum3.length - 1];
  const n3 = Math.max(2, Math.round(L3 / 0.5));
  const ds3 = L3 / n3;
  const pts: V3[] = [];
  let j3 = 0;
  for (let i = 0; i <= n3; i++) {
    const d = Math.min(L3, i * ds3);
    while (j3 < cum3.length - 2 && cum3[j3 + 1] < d) j3++;
    const span = cum3[j3 + 1] - cum3[j3] || 1;
    const k = (d - cum3[j3]) / span;
    pts.push([
      lerp(curve[j3][0], curve[j3 + 1][0], k),
      lerp(curve[j3][1], curve[j3 + 1][1], k),
      lerp(curve[j3][2], curve[j3 + 1][2], k),
    ]);
  }
  pts[0] = [...p0];
  pts[pts.length - 1] = [...F];
  const ds = ds3;
  const L = L3;

  // Continuous pacing: centre = 6 + 0.022 * 3D path length, allowed ±30 %.
  // The played leg also contains the start pad and the shorter end pad.
  const pad = 0.40;
  const padEndPlan = 0.10;
  const centre = 6 + 0.022 * L;
  const target = Math.max(1, centre * 0.95 - pad - padEndPlan);

  // Curvature cap uses 14 m/s^2 lateral by default. If even cruise 55 cannot reach the
  // target time, allow up to 23 m/s^2 lateral, still well under the 36 m/s^2 test limit,
  // and slow down only close to each bend.
  let lat = 14, span = 15;
  const buildProfile = (cruise: number) => speedProfile(pts, ds, L, cruise, { lat, accel: 11.5, endAccel: 8, endWithin: 50, span });

  let lo = 6, hi = 55;
  let prof = buildProfile(hi);
  if (prof.T > target) {
    lat = 20;
    span = 5;
    prof = buildProfile(hi);
  }
  // Still close to the slow end of the window (+30 %): take the bends a little harder.
  if (prof.T + pad + padEndPlan > centre * 1.27) {
    lat = 23;
    prof = buildProfile(hi);
  }
  // Longer time means the flight is too slow, so a lower cruise is the wrong way.
  // If even cruise 55 is slower than the target, keep 55. If it is faster, lower cruise.
  if (prof.T < target) {
    for (let k = 0; k < 22; k++) {
      const mid = (lo + hi) / 2;
      const p = buildProfile(mid);
      if (p.T < target) hi = mid; else lo = mid;
    }
    prof = buildProfile((lo + hi) / 2);
  }
  const T = prof.T;
  const times = prof.time;
  let rampStart = T;
  for (let i = 0; i < times.length; i++) {
    if (L - i * ds <= 60) { rampStart = times[i]; break; }
  }
  const holdN = Math.round(0.8 / H);

  const sOf = (t: number): number => {
    if (t <= 0) return 0;
    if (t >= T) return L;
    let loI = 0, hiI = times.length - 1;
    while (hiI - loI > 1) {
      const mid = (loI + hiI) >> 1;
      if (times[mid] <= t) loI = mid; else hiI = mid;
    }
    const spanT = times[hiI] - times[loI] || 1;
    const u = (t - times[loI]) / spanT;
    return Math.min(L, (loI + u) * ds);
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

  const sigma = 0.25;
  const dt120 = 1 / 120;
  const padN = Math.round(pad * 120);
  const padEnd = 0.10;
  const padEndN = Math.round(padEnd * 120);
  const coreN = Math.max(2, Math.round(T * 120));
  const nExt = padN + coreN + padEndN;
  const raw: V3[] = [];
  for (let i = 0; i <= nExt; i++) {
    const t = -pad + i * dt120;
    raw.push(t <= 0 ? [...p0] : t >= T ? [...F] : cubicAt(pts, sOf(t), ds));
  }
  const gauss1 = (a: number[]): number[] => {
    const n = a.length, rad = Math.ceil(sigma * 3 / dt120);
    const at = (i: number) =>
      i < 0 ? 2 * a[0] - a[Math.min(n - 1, -i)]
      : i >= n ? 2 * a[n - 1] - a[Math.max(0, 2 * (n - 1) - i)]
      : a[i];
    return a.map((_, i) => {
      let sum = 0, sw = 0;
      for (let k = -rad; k <= rad; k++) {
        const w = Math.exp(-0.5 * (k * dt120 / sigma) ** 2);
        sum += at(i + k) * w; sw += w;
      }
      return sum / sw;
    });
  };
  const gauss3 = (arr: V3[]): V3[] => {
    const rad = Math.ceil(sigma * 3 / dt120);
    return arr.map((_, i) => {
      const acc: V3 = [0, 0, 0];
      let sw = 0;
      for (let k = -rad; k <= rad; k++) {
        const q = arr[clamp(i + k, 0, arr.length - 1)];
        const w = Math.exp(-0.5 * (k * dt120 / sigma) ** 2);
        acc[0] += q[0] * w; acc[1] += q[1] * w; acc[2] += q[2] * w; sw += w;
      }
      return [acc[0] / sw, acc[1] / sw, acc[2] / sw];
    });
  };
  const smoothPos = gauss3(raw);

  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const angles = (from: V3, to: V3): [number, number] => {
    const v = vsub(to, from);
    return [Math.atan2(v[0], v[2]), Math.atan2(v[1], Math.hypot(v[0], v[2]))];
  };
  const marks: { x: number; z: number }[] = [];
  for (let d = 0; d <= total; d += 2) marks.push(alongLine(line, d));
  const yaw0 = Math.atan2(viewLook[0], viewLook[2]);
  const pit0 = Math.asin(clamp(viewLook[1], -1, 1));
  const asp = aspect > 0.2 ? aspect : 16 / 9;
  const aerial = flyVerticalFov(66.5, asp);
  const vertical = Math.tan(aerial * Math.PI / 360);
  const horizontal = vertical * asp;
  const yawGoal: number[] = [], pitGoal: number[] = [];
  let m = 0, prevYaw = yaw0;
  for (let i = 0; i <= nExt; i++) {
    const t = -pad + i * dt120, c = smoothPos[i];
    let bm = m, bDist = Infinity;
    for (let k = m; k < Math.min(marks.length, m + 40); k++) {
      const q = Math.hypot(marks[k].x - c[0], marks[k].z - c[2]);
      if (q < bDist) { bDist = q; bm = k; }
    }
    m = bm;
    const a = alongLine(line, Math.min(total, m * 2 + 82));
    const [ya, pa] = angles(c, [a.x, surface(g, a.x, a.z) + 1.5, a.z]);
    const [yp, pp] = angles(c, pin);
    const toPin = smoother((t - T * 0.55) / Math.max(0.1, T * 0.45));
    const blend = smoother(t / 1.6);
    // Keep the flag near the central 40% of the projected picture
    // without pushing the approaching fairway beyond the opposite edge.
    const bend = wrap(yp - ya);
    const shift = Math.sign(bend) * clamp(Math.abs(bend) - Math.atan(0.4 * horizontal), 0, Math.atan(0.7 * horizontal));
    const y = ya + shift + wrap(bend - shift) * toPin;
    prevYaw += wrap(yaw0 + wrap(y - yaw0) * blend - prevYaw);
    yawGoal.push(prevYaw);
    // Place the landing area below centre, retaining a view over the crest.
    const cruisePitch = pa + Math.atan(0.35 * vertical);
    pitGoal.push(lerp(pit0, lerp(cruisePitch, pp, toPin), blend));
  }

  const rateLimit = (goal: number[], degPerS: number): number[] => {
    const n = goal.length, first = goal[0], last = goal[n - 1];
    const i0 = padN, i1 = n - 1 - padEndN;
    const w = Math.max(degPerS * Math.PI / 180, 1.02 * Math.abs(last - first) / (Math.max(1, i1 - i0) * dt120));
    const step = w * dt120;
    const cone = goal.map((v, i) => {
      const aa = Math.max(0, i - i0) * step, bb = Math.max(0, i1 - i) * step;
      return clamp(v, Math.max(first - aa, last - bb), Math.min(first + aa, last + bb));
    });
    const f = [...cone], r = [...cone];
    for (let i = 1; i < n; i++) f[i] = clamp(cone[i], f[i - 1] - step, f[i - 1] + step);
    for (let i = n - 2; i >= 0; i--) r[i] = clamp(cone[i], r[i + 1] - step, r[i + 1] + step);
    return f.map((v, i) => (v + r[i]) / 2);
  };
  const extS = nExt * dt120;
  const flightFrames = Math.max(2, Math.round(extS / H));
  const flightS = flightFrames * H;
  const step120 = nExt / flightFrames;

  const green = flyVerticalFov(58, asp);
  const teeH = flyHorizontalFov(start.fov, asp);
  const short = Math.hypot(ball.x - pinX, ball.z - pinZ) < 200;
  const narrow = flyVerticalFov(teeH - 3, asp);
  const fovAt = (seconds: number): number => {
    const t = Math.min(flightS, seconds);
    if (short) return lerp(start.fov, narrow, smoother(t / Math.max(3.2, flightS)));
    const up = lerp(start.fov, aerial, smoother(t / 4.0));
    return lerp(up, green, smoother((t - flightS * 0.55) / Math.max(1.2, flightS * 0.45)));
  };

  const pit = gauss1(rateLimit(pitGoal, 12));
  let yaw = gauss1(rateLimit(yawGoal, 30));

  // The path passes tall things at a safe distance, but looking across one on the way past can
  // fill the picture with it. Turn the look away just enough, on the side that needs least.
  {
    const COVER_LANDMARK = 0.36, COVER_TREE = 0.30;
    const TURN_STEP = 0.5 * Math.PI / 180, TURN_STEPS = 70;
    const EASE = 144; // samples (1.2 s) to turn away, and to turn back
    const limitOf = (o: FlyObstacle) => (o.landmark ? COVER_LANDMARK : COVER_TREE);
    const tvs = smoothPos.map((_, i) => Math.tan(fovAt(i / step120 * H) * Math.PI / 360));
    const tvMin = tvs.reduce((q, x) => Math.min(q, x), Infinity);
    // Beyond this distance the projected box cannot reach the limit.
    const reach2 = (o: FlyObstacle) => 2 * o.r * (o.top - o.base) / (tvMin * tvMin * asp * limitOf(o));
    const samples: number[] = [];
    for (let i = 0; i < nExt; i += 2) {
      if (vlen(vsub(smoothPos[i], p0)) >= 12) samples.push(i);
    }
    const within = (o: FlyObstacle, i: number) =>
      (o.x - smoothPos[i][0]) ** 2 + (o.z - smoothPos[i][2]) ** 2 <= reach2(o);
    const close = obs.filter((o) => samples.some((i) => within(o, i)));
    /** Fraction of the picture covered by the box around an obstacle; same measure as viewCoverage in flyoverPath. */
    const coverage = (o: FlyObstacle, i: number, yv: number): number => {
      const c = smoothPos[i], tv = tvs[i], th = tv * asp;
      const sy = Math.sin(yv), cy = Math.cos(yv), sp = Math.sin(pit[i]), cp = Math.cos(pit[i]);
      const dx = o.x - c[0], dy = o.base + (o.top - o.base) * 0.55 - c[1], dz = o.z - c[2];
      const ahead = dx * sy + dz * cy;
      const z = ahead * cp + dy * sp;
      if (z <= 1) return 0;
      const sx = (dz * sy - dx * cy) / (z * th), su = (dy * cp - ahead * sp) / (z * tv);
      const hw = o.r / (z * th), hh = (o.top - o.base) * 0.5 / (z * tv);
      const w = Math.min(1, sx + hw) - Math.max(-1, sx - hw);
      const h = Math.min(1, su + hh) - Math.max(-1, su - hh);
      return w > 0 && h > 0 ? w * h / 4 : 0;
    };
    const turn = new Array<number>(nExt + 1).fill(0);
    for (let pass = 0; close.length && pass < 3; pass++) {
      let changed = false;
      const extra = new Array<number>(nExt + 1).fill(0);
      for (const o of close) {
        const over = samples.filter((i) => within(o, i) && coverage(o, i, yaw[i]) > limitOf(o));
        if (!over.length) continue;
        let pick: number[] | null = null, pickMax = Infinity, pickSide = 1;
        for (const side of [-1, 1]) {
          const need = over.map((i) => {
            for (let k = 1; k <= TURN_STEPS; k++) {
              if (coverage(o, i, yaw[i] + side * k * TURN_STEP) <= limitOf(o)) return k * TURN_STEP;
            }
            return Infinity;
          });
          const most = Math.max(...need);
          if (most < pickMax) { pick = need; pickMax = most; pickSide = side; }
        }
        if (!pick) continue;
        changed = true;
        over.forEach((at, q) => {
          for (let i = Math.max(0, at - EASE); i <= Math.min(nExt, at + EASE); i++) {
            const v = pick![q] * 0.5 * (1 + Math.cos(Math.PI * (i - at) / EASE));
            if (v > Math.abs(extra[i])) extra[i] = pickSide * v;
          }
        });
      }
      if (!changed) break;
      // The first and last looks stay on the tee view and the pin.
      for (let i = 0; i <= nExt; i++) turn[i] += extra[i] * smoother(i / EASE) * smoother((nExt - i) / EASE);
      yaw = gauss1(rateLimit(yawGoal.map((v, i) => v + turn[i]), 30));
    }
  }

  const pos: V3[] = [];
  const dirs: V3[] = [];
  for (let i = 0; i <= flightFrames; i++) {
    const f = Math.min(nExt, i * step120);
    const i0 = Math.min(nExt - 1, Math.floor(f));
    const k = f - i0;
    pos.push(cubicAt(smoothPos, f, 1));
    const yv = lerp(yaw[i0], yaw[Math.min(yaw.length - 1, i0 + 1)], k), pv = lerp(pit[i0], pit[Math.min(pit.length - 1, i0 + 1)], k);
    dirs.push([Math.sin(yv) * Math.cos(pv), Math.sin(pv), Math.cos(yv) * Math.cos(pv)]);
  }
  for (let k = 0; k < holdN; k++) { pos.push([...pos[pos.length - 1]]); dirs.push([...dirs[dirs.length - 1]]); }

  const fov = pos.map((_, i) => fovAt(i * H));
  fov[0] = start.fov;

  return {
    pos, dir: dirs, fov,
    flightS, holdS: holdN * H,
    rampDownAt: Math.max(0, pad + rampStart),
    legS: flightS,
    cruise: prof.v.reduce((m, x) => Math.max(m, x), 0),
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
