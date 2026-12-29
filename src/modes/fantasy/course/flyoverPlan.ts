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
  limits: { lat: number; accel: number; endAccel: number; endWithin: number },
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
  const span = Math.max(1, Math.round(15 / ds));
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

  const step = straight < 220 ? 55 : 90;
  for (let d = Math.max(lead + 30, step); d < total - 48; d += step) {
    const q = alongLine(line, d);
    const u = d <= swingStart ? 0 : smoother((d - swingStart) / Math.max(1, (total - 32) - swingStart));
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

  // Go around thin tall obstacles instead of climbing over them.
  const skipObs = new Set<FlyObstacle>();
  {
    const heights = g.samples.map((q) => g.sampleHeight(q.x, q.z)).sort((a, b) => a - b);
    const median = heights.length ? heights[Math.floor(heights.length / 2)] : 0;
    const probeControls: V3[] = controls.map((c) => [c[0], 0, c[2]]);
    const saveP0 = p0[1], saveF = F[1];
    p0[1] = 0; F[1] = 0;
    const probe = build(probeControls);
    p0[1] = saveP0; F[1] = saveF;
    const pp = probe.pts;
    const pd = [0];
    for (let i = 1; i < pp.length; i++) pd.push(pd[i - 1] + Math.hypot(pp[i][0] - pp[i - 1][0], pp[i][2] - pp[i - 1][2]));
    const nearest = (x: number, z: number) => {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < pp.length; i++) {
        const dd = (pp[i][0] - x) ** 2 + (pp[i][2] - z) ** 2;
        if (dd < bd) { bd = dd; bi = i; }
      }
      return { i: bi, dist: Math.sqrt(bd), d: pd[bi] };
    };
    const centreAt = (x: number, z: number) => {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < line.length; i++) {
        const dd = (line[i].x - x) ** 2 + (line[i].z - z) ** 2;
        if (dd < bd) { bd = dd; bi = i; }
      }
      return line[bi];
    };
    for (const o of obs) {
      if (2 * o.r >= 40) continue;
      if (o.top + 9.5 < median + 25) continue;
      const n = nearest(o.x, o.z);
      if (n.dist > o.r + 16) continue;
      if (n.d < 20 || n.d > pd[pd.length - 1] - 16) continue;
      skipObs.add(o);
      const i = n.i;
      const i0 = Math.max(0, i - 2), i1 = Math.min(pp.length - 1, i + 2);
      let tx = pp[i1][0] - pp[i0][0], tz = pp[i1][2] - pp[i0][2];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      const side = (o.x - pp[i][0]) * nx + (o.z - pp[i][2]) * nz;
      const c = centreAt(pp[i][0], pp[i][2]);
      const centreSide = (c.x - pp[i][0]) * nx + (c.z - pp[i][2]) * nz;
      // Prefer the side nearer the fairway centre, unless that side runs into the obstacle.
      let dir = centreSide >= 0 ? 1 : -1;
      if (Math.sign(side) === dir && n.dist < o.r + 14) dir = -dir;
      const need = o.r + 22;
      // signed offset of obstacle along normal: side. Path is at 0.
      // If we move path by dir * A, new signed position of obstacle relative to path is side - dir*A.
      // We want |side - dir*A| >= need.
      let A = 0;
      if (dir * side > 0) {
        // obstacle is on the chosen side; must cross past it
        A = side * dir + need;
      } else {
        A = Math.max(0, need - Math.abs(side));
      }
      if (A < 0.5) continue;
      const W = 110;
      const dc = n.d;
      const bump = (d: number) => {
        const u = (d - dc) / W;
        if (Math.abs(u) >= 1) return 0;
        const q = 1 - u * u;
        return q * q * q;
      };
      const cumC = [0];
      for (let k = 1; k < controls.length; k++) cumC.push(cumC[k - 1] + Math.hypot(controls[k][0] - controls[k - 1][0], controls[k][2] - controls[k - 1][2]));
      const scale = (pd[pd.length - 1] || 1) / (cumC[cumC.length - 1] || 1);
      // Put a control on the detour crest so the spline actually reaches the sideways offset.
      // Crest on the current control polyline, not the original probe, so a later detour cannot pull the path backwards.
      let insertAt = controls.length - 1;
      for (let k = 1; k < controls.length; k++) {
        if (cumC[k] * scale >= dc) { insertAt = k; break; }
      }
      const prev = controls[insertAt - 1], next = controls[insertAt];
      const seg = Math.hypot(next[0] - prev[0], next[2] - prev[2]) || 1;
      const along = Math.max(0, Math.min(1, (dc - cumC[insertAt - 1] * scale) / Math.max(1e-6, (cumC[insertAt] - cumC[insertAt - 1]) * scale)));
      const crest: V3 = [lerp(prev[0], next[0], along), 0, lerp(prev[2], next[2], along)];
      if (Math.hypot(prev[0] - crest[0], prev[2] - crest[2]) > 8 && Math.hypot(next[0] - crest[0], next[2] - crest[2]) > 8 && seg > 16) {
        controls.splice(insertAt, 0, crest);
      }
      const cum2 = [0];
      for (let k = 1; k < controls.length; k++) cum2.push(cum2[k - 1] + Math.hypot(controls[k][0] - controls[k - 1][0], controls[k][2] - controls[k - 1][2]));
      const scale2 = (pd[pd.length - 1] || 1) / (cum2[cum2.length - 1] || 1);
      for (let k = 1; k < controls.length - 1; k++) {
        const d = cum2[k] * scale2;
        const b = bump(d);
        if (b <= 0) continue;
        controls[k][0] += nx * dir * A * b;
        controls[k][2] += nz * dir * A * b;
      }
    }
  }

  {
    const heights = g.samples.map((q) => g.sampleHeight(q.x, q.z)).sort((a, b) => a - b);
    const median = heights.length ? heights[Math.floor(heights.length / 2)] : 0;
    const probeControls: V3[] = controls.map((c) => [c[0], 0, c[2]]);
    const saveP0 = p0[1], saveF = F[1];
    p0[1] = 0; F[1] = 0;
    const probe = build(probeControls);
    p0[1] = saveP0; F[1] = saveF;
    for (const o of obs) {
      if (skipObs.has(o)) continue;
      if (2 * o.r >= 40) continue;
      if (o.top + 9.5 < median + 25) continue;
      let minD = Infinity;
      for (const q of probe.pts) minD = Math.min(minD, Math.hypot(q[0] - o.x, q[2] - o.z));
      if (minD > o.r + 3 && minD < o.r + 14) skipObs.add(o);
    }
  }

  // Plan view only: the C2 spline is fitted to (x, z). Height is a separate function of plan distance.
  const planControls: V3[] = controls.map((c) => [c[0], 0, c[2]]);
  const savedP0: V3 = [...p0];
  const savedF: V3 = [...F];
  p0[1] = 0;
  F[1] = 0;
  const planBuilt = build(planControls);
  p0[1] = savedP0[1];
  F[1] = savedF[1];
  const planPts = planBuilt.pts;
  const planD = [0];
  for (let i = 1; i < planPts.length; i++) {
    planD.push(planD[i - 1] + Math.hypot(planPts[i][0] - planPts[i - 1][0], planPts[i][2] - planPts[i - 1][2]));
  }
  const D = planD[planD.length - 1] || 1;

  // required(d) = max terrain/tree top within the corridor + 9.5 m, every 2 m,
  // from the point where 8 m clearance is demanded (after the tee climb).
  const reqD: number[] = [0];
  const reqY: number[] = [p0[1]];
  const climbSkip = 28;
  for (let d = 2; d < D - 1; d += 2) {
    if (d < climbSkip) continue;
    // The arrival is fixed at the green height; samples inside the last 12 m are the landing.
    if (d > D - 12) continue;
    let j = 0;
    while (j < planD.length - 2 && planD[j + 1] < d) j++;
    const span = planD[j + 1] - planD[j] || 1;
    const k = (d - planD[j]) / span;
    const x = lerp(planPts[j][0], planPts[j + 1][0], k);
    const z = lerp(planPts[j][2], planPts[j + 1][2], k);
    reqD.push(d);
    reqY.push(corridorTop(g, obs, x, z, skipObs) + 9.5);
  }
  reqD.push(D);
  reqY.push(F[1]);

  // Upper concave hull: upper chain of the convex hull. Slopes only decrease,
  // so the height has at most one rise and one descent and cannot dip.
  const hullIdx: number[] = [];
  for (let i = 0; i < reqD.length; i++) {
    while (hullIdx.length >= 2) {
      const a = hullIdx[hullIdx.length - 2], b = hullIdx[hullIdx.length - 1];
      const cross = (reqD[b] - reqD[a]) * (reqY[i] - reqY[a]) - (reqY[b] - reqY[a]) * (reqD[i] - reqD[a]);
      if (cross >= -1e-9) hullIdx.pop();
      else break;
    }
    hullIdx.push(i);
  }
  const hullAt = (d: number): number => {
    if (d <= reqD[hullIdx[0]]) return reqY[hullIdx[0]];
    if (d >= reqD[hullIdx[hullIdx.length - 1]]) return reqY[hullIdx[hullIdx.length - 1]];
    let lo = 0, hi = hullIdx.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (reqD[hullIdx[mid]] <= d) lo = mid; else hi = mid;
    }
    const a = hullIdx[lo], b = hullIdx[hi];
    const u = (d - reqD[a]) / Math.max(1e-6, reqD[b] - reqD[a]);
    return lerp(reqY[a], reqY[b], u);
  };

  const stepH = 0.5;
  const nH = Math.max(2, Math.round(D / stepH));
  const dd = D / nH;
  const rawY = new Array<number>(nH + 1);
  for (let i = 0; i <= nH; i++) rawY[i] = hullAt(i * dd);
  rawY[0] = p0[1];
  rawY[nH] = F[1];

  const smoothHeight = (src: number[], sigmaM: number): number[] => {
    const rad = Math.max(1, Math.ceil(sigmaM * 3 / dd));
    const win = Math.max(1, Math.min(src.length - 1, Math.round(12 / dd)));
    const slope0 = (src[win] - src[0]) / (win * dd);
    const slope1 = (src[src.length - 1] - src[src.length - 1 - win]) / (win * dd);
    const at = (i: number): number => {
      if (i < 0) return src[0] + slope0 * i * dd;
      if (i >= src.length) return src[src.length - 1] + slope1 * (i - (src.length - 1)) * dd;
      return src[i];
    };
    const ker: number[] = [];
    for (let k = -rad; k <= rad; k++) ker.push(Math.exp(-0.5 * (k * dd / sigmaM) ** 2));
    const out = new Array<number>(src.length);
    for (let i = 0; i < src.length; i++) {
      let sum = 0, wsum = 0;
      for (let k = -rad; k <= rad; k++) {
        const w = ker[k + rad];
        sum += at(i + k) * w;
        wsum += w;
      }
      out[i] = sum / wsum;
    }
    // Fix endpoints with a linear term so the tee and green heights stay exact.
    const e0 = out[0] - src[0];
    const e1 = out[out.length - 1] - src[src.length - 1];
    for (let i = 0; i < out.length; i++) out[i] -= lerp(e0, e1, i / Math.max(1, out.length - 1));
    out[0] = src[0];
    out[out.length - 1] = src[src.length - 1];
    return out;
  };

  let yOfD = smoothHeight(rawY, 18);

  const requiredAt = (d: number): number => {
    if (d < climbSkip) return -Infinity;
    let best = -Infinity;
    for (let i = 0; i < reqD.length; i++) {
      if (Math.abs(reqD[i] - d) <= 1.01) best = Math.max(best, reqY[i]);
    }
    return best;
  };
  for (let lift = 0; lift < 3; lift++) {
    let deficit = 0;
    for (let i = 1; i < nH; i++) {
      const need = requiredAt(i * dd);
      if (need > -1e8) deficit = Math.max(deficit, need - yOfD[i]);
    }
    if (deficit <= 0.05) break;
    for (let i = 0; i <= nH; i++) {
      const bump = Math.sin(Math.PI * (i * dd) / D) ** 2;
      yOfD[i] += deficit * bump;
    }
    yOfD[0] = p0[1];
    yOfD[nH] = F[1];
  }

  const yAtPlan = (d: number): number => {
    const f = clamp(d / dd, 0, nH);
    const i = Math.min(nH - 1, Math.floor(f));
    return lerp(yOfD[i], yOfD[i + 1], f - i);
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
  const target = Math.max(1, centre - pad - padEndPlan);

  const buildProfile = (cruise: number) => speedProfile(pts, ds, L, cruise, { lat: 14, accel: 9, endAccel: 6, endWithin: 60 });

  let lo = 6, hi = 55;
  let prof = buildProfile(hi);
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
  const holdN = Math.round(1.0 / H);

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
  const looks: V3[] = [];
  const look0: V3 = [p0[0] + viewLook[0] * 60, p0[1] + viewLook[1] * 60, p0[2] + viewLook[2] * 60];
  for (let i = 0; i <= nExt; i++) {
    const t = -pad + i * dt120;
    if (t <= 0) {
      raw.push([...p0]);
      looks.push([...look0]);
      continue;
    }
    if (t >= T) {
      raw.push([...F]);
      looks.push([...pin]);
      continue;
    }
    const sArc = sOf(t);
    raw.push(cubicAt(pts, sArc, ds));
    const ahead = alongLine(line, Math.min(total, Math.max(0, (sArc / Math.max(L, 1)) * total + 60)));
    const lookAhead: V3 = [ahead.x, surface(g, ahead.x, ahead.z) + 1.5, ahead.z];
    const toPin = smoother((t - T * 0.55) / Math.max(0.1, T * 0.45));
    const goal: V3 = [lerp(lookAhead[0], pin[0], toPin), lerp(lookAhead[1], pin[1], toPin), lerp(lookAhead[2], pin[2], toPin)];
    const blend = smoother(t / 1.6);
    looks.push([lerp(look0[0], goal[0], blend), lerp(look0[1], goal[1], blend), lerp(look0[2], goal[2], blend)]);
  }

  const gauss = (arr: V3[], sigmaS: number): V3[] => {
    const rad = Math.max(1, Math.ceil(sigmaS * 3 / dt120));
    const ker: number[] = [];
    for (let k = -rad; k <= rad; k++) ker.push(Math.exp(-0.5 * (k * dt120 / sigmaS) ** 2));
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
    return out;
  };
  const smoothPos = gauss(raw, sigma);
  const smoothLook = gauss(looks, sigma);

  const extS = nExt * dt120;
  const flightFrames = Math.max(2, Math.round(extS / H));
  const flightS = flightFrames * H;
  const pos: V3[] = [];
  const dirs: V3[] = [];
  const step120 = nExt / flightFrames;
  for (let i = 0; i <= flightFrames; i++) {
    const f = Math.min(nExt, i * step120);
    const i0 = Math.min(nExt - 1, Math.floor(f));
    const k = f - i0;
    const sample = (arr: V3[]): V3 => {
      if (Math.abs(k) < 1e-8) return [...arr[Math.min(i0, arr.length - 1)]] as V3;
      const pA = arr[Math.max(0, i0 - 1)], pB = arr[i0], pC = arr[Math.min(arr.length - 1, i0 + 1)], pD = arr[Math.min(arr.length - 1, i0 + 2)];
      const o: V3 = [0, 0, 0];
      for (let q = 0; q < 3; q++) {
        const k2 = k * k, k3 = k2 * k;
        o[q] = 0.5 * ((2 * pB[q]) + (-pA[q] + pC[q]) * k + (2 * pA[q] - 5 * pB[q] + 4 * pC[q] - pD[q]) * k2 + (-pA[q] + 3 * pB[q] - 3 * pC[q] + pD[q]) * k3);
      }
      return o;
    };
    pos.push(sample(smoothPos));
    dirs.push(vnorm(vsub(sample(smoothLook), pos[pos.length - 1])));
  }
  for (let k = 0; k < holdN; k++) { pos.push([...pos[pos.length - 1]]); dirs.push([...dirs[dirs.length - 1]]); }

  const asp = aspect > 0.2 ? aspect : 16 / 9;
  const aerial = flyVerticalFov(66.5, asp);
  const green = flyVerticalFov(58, asp);
  const teeH = flyHorizontalFov(start.fov, asp);
  const short = Math.hypot(ball.x - pinX, ball.z - pinZ) < 200;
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


