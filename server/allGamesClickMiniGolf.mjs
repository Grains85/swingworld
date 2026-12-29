// Mini-golf clicks chosen from each hole's own lane geometry.
import * as THREE from "three";
import { fresh, click, inner, W, H } from "./clickAimTest.mjs";
const ph = await import("../src/modes/arena/minigolf/physics.ts");

// straight with moving windmill, hills and a bend, a loop, tunnels, and a moving carousel
const HOLES = [
  { id: "windmill", shape: "straight, windmill" },
  { id: "hills", shape: "bend and hills" },
  { id: "jump", shape: "jump ramp" },
  { id: "carousel", shape: "moving obstacles" },
  { id: "lighthouse", shape: "tunnels" },
];
const r2 = (v) => +v.toFixed(2);
const angle = (ax, az, bx, bz) => Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * az * 0 + az * bz)) * 180 / Math.PI;

function screen(mode, x, y, z) {
  mode.camera.updateMatrixWorld(true);
  const v = new THREE.Vector3(x, y, z).project(mode.camera);
  return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, visible: v.z > -1 && v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.96 };
}

/** First point where the camera ray through this pixel meets the lane's ground. */
function groundHit(mode, m, p) {
  const ray = new THREE.Raycaster();
  mode.camera.updateMatrixWorld(true);
  ray.setFromCamera(new THREE.Vector2((p.x / W) * 2 - 1, 1 - (p.y / H) * 2), mode.camera);
  const { origin: o, direction: d } = ray.ray;
  const h = m.hole;
  const under = (t) => o.y + d.y * t < h.height(o.x + d.x * t, o.z + d.z * t, m.clock);
  for (let t = 0.05; t <= 60.0001; t += 0.05) {
    if (under(t)) {
      let lo = t - 0.05, hi = t;
      for (let k = 0; k < 20; k++) { const mid = (lo + hi) / 2; if (under(mid)) hi = mid; else lo = mid; }
      return { x: o.x + d.x * hi, z: o.z + d.z * hi };
    }
  }
  return null;
}

function firstOnRay(mode, m, x, z) {
  const hit = groundHit(mode, m, screen(mode, x, m.hole.height(x, z, m.clock), z));
  return !!hit && Math.hypot(hit.x - x, hit.z - z) <= 0.2;
}

/** Where the ball's centre first touches the lane's outer border along the clicked line. */
function contactAlong(h, x, z, tx, tz) {
  const edge = exitAlong(h, x, z, tx, tz);
  const d = Math.hypot(tx - x, tz - z);
  const ux = (tx - x) / d, uz = (tz - z) / d;
  const bx = x + ux * edge, bz = z + uz * edge;
  let best = Math.max(0, edge - ph.BALL_R), nearest = Infinity, wall = null;
  for (const ring of h.outlines) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], c = ring[(i + 1) % ring.length];
    const ex = c[0] - a[0], ez = c[1] - a[1], l2 = ex * ex + ez * ez;
    const u = l2 ? Math.max(0, Math.min(1, ((bx - a[0]) * ex + (bz - a[1]) * ez) / l2)) : 0;
    const dist = Math.hypot(bx - a[0] - ex * u, bz - a[1] - ez * u);
    if (dist < nearest) { nearest = dist; wall = [a, c]; }
  }
  if (wall) {
    const [a, c] = wall, l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (l > 0) {
      const nx = -(c[1] - a[1]) / l, nz = (c[0] - a[0]) / l;
      const side = (x - a[0]) * nx + (z - a[1]) * nz;
      const toward = ux * nx + uz * nz;
      const target = side >= 0 ? ph.BALL_R : -ph.BALL_R;
      if (Math.abs(side) > ph.BALL_R && Math.abs(toward) > 1e-8) {
        const v = (target - side) / toward;
        if (v >= 0 && v >= edge - 4 * ph.BALL_R && v <= edge) best = v;
      }
    }
  }
  return [x + ux * best, z + uz * best];
}

const hidden = new WeakMap();

function onLane(h, x, z) {
  return ph.insideAny(h.outlines, x, z) && !ph.insideAny(h.islands, x, z) && !ph.insideAny(h.water, x, z);
}

/** Where the ball's line first leaves the outer lane borders. */
function exitAlong(h, x, z, tx, tz) {
  let last = 0;
  const d = Math.hypot(tx - x, tz - z);
  const n = Math.ceil(d / 0.01);
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    if (!ph.insideAny(h.outlines, x + (tx - x) * f, z + (tz - z) * f)) return last;
    last = f * d;
  }
  return last;
}

async function setup(id) {
  const mode = await fresh("mini-golf");
  const m = inner(mode);
  const i = m.holes.findIndex((h) => h.id === id);
  if (i < 0) throw new Error("no mini-golf hole " + id);
  m.goTo(i);
  for (let k = 0; k < 600 && m.phase !== "aim"; k++) mode.update(1 / 60);
  mode.camera.updateMatrixWorld(true);
  mode.scene.updateMatrixWorld(true);
  return { mode, m };
}

function choose(mode, m) {
  const h = m.hole, b = m.ball;
  const pts = [];
  hidden.set(mode, []);
  const visible = (x, z) => {
    const p = screen(mode, x, h.height(x, z, m.clock), z);
    if (!p.visible) return false;
    // If the camera ray meets something else first, the click is really on that surface.
    if (!firstOnRay(mode, m, x, z)) {
      hidden.get(mode).push({ x, z });
      return false;
    }
    return true;
  };
  const add = (kind, x, z) => {
    if (Math.hypot(x - b.x, z - b.z) < 0.6 || !visible(x, z)) return;
    if (pts.some((p) => Math.hypot(p.x - x, p.z - z) < 0.3)) return;
    pts.push({ kind, x, z });
  };
  // Walk along the hole's route and take free points on alternate sides of its centre line.
  const segments = [];
  let total = 0;
  for (let i = 1; i < h.route.length; i++) {
    const a = h.route[i - 1], c = h.route[i];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    segments.push({ a, c, len, from: total });
    total += len;
  }
  let free = 0, blocked = 0;
  const fractions = [0.16, 0.28, 0.4, 0.52, 0.64, 0.76, 0.86];
  for (let fi = 0; fi < fractions.length; fi++) {
    const f = fractions[fi];
    // Extra samples replace hidden points beyond the jump.
    if (fi === 6 && hidden.get(mode).length) fractions.push(0.7, 0.8, 0.9, 0.1, 0.22, 0.34);
    const s = segments.find((q) => f * total <= q.from + q.len) ?? segments[segments.length - 1];
    const u = (f * total - s.from) / s.len;
    const ux = (s.c[0] - s.a[0]) / s.len, uz = (s.c[1] - s.a[1]) / s.len;
    const side = (free % 2 ? -1 : 1) * 0.45;
    const x = s.a[0] + (s.c[0] - s.a[0]) * u - uz * side;
    const z = s.a[1] + (s.c[1] - s.a[1]) * u + ux * side;
    if (!onLane(h, x, z) || Math.hypot(x - h.cup[0], z - h.cup[1]) < 0.8) continue;
    if (h.pipes.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 0.3)) continue;
    if (ph.clearWay(h, b.x, b.z, x, z)) {
      if (free < 4) { const n = pts.length; add("inside", x, z); if (pts.length > n) free++; }
    } else if (blocked < 1) {
      const n = pts.length; add("blocked", x, z); if (pts.length > n) blocked++;
    }
  }
  // Tunnels are part of the hole: click the entrance of the middle tunnel.
  if (h.pipes.length) {
    const p = h.pipes[Math.floor(h.pipes.length / 2)];
    add("tunnel", p.x, p.z);
  }
  // Outside points on both sides, beyond the first section of the route.
  const s = segments[0];
  const ux = (s.c[0] - s.a[0]) / s.len, uz = (s.c[1] - s.a[1]) / s.len;
  for (const side of [-1, 1]) {
    const along = Math.min(4, s.len * 0.5);
    for (let off = 1; off < 8; off += 0.25) {
      const x = s.a[0] + ux * along - uz * side * off;
      const z = s.a[1] + uz * along + ux * side * off;
      if (!ph.insideAny(h.outlines, x, z)) {
        if (!ph.insideAny(h.outlines, x - uz * side * 0.6, z + ux * side * 0.6)) {
          add("outside", x - uz * side * 0.6, z + ux * side * 0.6);
          // If this spot is hidden, use another visible spot outside the same side, nearer the tee.
          let added = pts.some((q) => q.kind === "outside" && Math.abs(q.x - (x - uz * side * 0.6)) < 0.01 && Math.abs(q.z - (z + ux * side * 0.6)) < 0.01);
          for (const back of [1.5, 2.5, 3, 1]) {
            if (added) break;
            for (let o = 0.5; o < 8 && !added; o += 0.25) {
              const qx = s.a[0] + ux * back - uz * side * o, qz = s.a[1] + uz * back + ux * side * o;
              if (!ph.insideAny(h.outlines, qx, qz)) {
                const px = qx - uz * side * 0.6, pz = qz + ux * side * 0.6;
                const n = pts.length;
                add("outside", px, pz);
                added = pts.length > n;
                break;
              }
            }
          }
        }
        break;
      }
    }
  }
  // Click the cup from the tee if its line is clear; otherwise play from the last corner before it.
  add("cup", h.cup[0], h.cup[1]);
  return pts;
}

export async function measureMiniGolf(limit = 0.3) {
  const rows = [];
  for (const spec of HOLES) {
    const first = await setup(spec.id);
    const picks = choose(first.mode, first.m);
    for (const q of hidden.get(first.mode))
      console.log("   skipped " + spec.id + ": (" + r2(q.x) + ", " + r2(q.z) + ") hidden; the camera ray hits another surface first");
    first.mode.dispose?.();
    for (const pick of picks) {
      const { mode, m } = await setup(spec.id);
      const h = m.hole;
      if (pick.kind === "cup" && !ph.clearWay(h, m.ball.x, m.ball.z, h.cup[0], h.cup[1])) {
        // Approach the cup along the final part of the route, as after previous putts.
        const prev = h.route[h.route.length - 2];
        let x = prev[0], z = prev[1];
        if (Math.hypot(x - h.cup[0], z - h.cup[1]) < 1 || !ph.clearWay(h, x, z, h.cup[0], h.cup[1])) {
          x = h.cup[0]; z = h.cup[1] + 2;
        }
        for (const back of [0, 0.5, 1, 1.5]) {
          if (onLane(h, x, z) && ph.clearWay(h, x, z, h.cup[0], h.cup[1])) break;
          x = h.cup[0] + (prev[0] - h.cup[0]) * 0.5;
          z = h.cup[1] + (prev[1] - h.cup[1]) * 0.5 + back * 0;
        }
        const seat = m.round.seats[m.round.active];
        seat.x = x; seat.z = z;
        m.ball = ph.newBall(h, x, z, m.clock);
        for (let k = 0; k < 30; k++) mode.update(1 / 60);
        mode.camera.updateMatrixWorld(true);
      }
      const b0 = { x: m.ball.x, z: m.ball.z };
      const clock0 = m.clock;
      if (!firstOnRay(mode, m, pick.x, pick.z)) {
        console.log("   skipped " + spec.id + " " + pick.kind + ": (" + r2(pick.x) + ", " + r2(pick.z) + ") hidden; the camera ray hits another surface first");
        mode.dispose?.();
        continue;
      }
      const p = screen(mode, pick.x, h.height(pick.x, pick.z, m.clock), pick.z);
      let shot = null;
      const hit = m.hit.bind(m);
      m.hit = (heading, speed) => { shot = { heading, speed }; return hit(heading, speed); };
      const t0 = performance.now();
      const how = click(mode, p.x, p.y, true);
      const clickMs = performance.now() - t0;
      let moved = false, holed = false, collided = false, tunnel = false;
      let launchMs = -1;
      if (shot) {
        for (let i = 0; i < 60 * 30; i++) {
          mode.update(1 / 60);
          const b = m.ball;
          if (!moved && Math.hypot(b.x - b0.x, b.z - b0.z) > 0.02) { moved = true; launchMs = Math.round(performance.now() - t0); }
          if (b.state === "pipe" || b.state === "loop") tunnel = true;
          if (b.state === "hole") { holed = true; break; }
          if (b.state === "water") break;
          if (m.phase !== "roll") break;
          const dx = b.x - b0.x, dz = b.z - b0.z;
          const side = Math.abs(dx * Math.cos(shot.heading) + dz * Math.sin(shot.heading));
          if (side > 0.25) collided = true;
        }
      }
      const end = holed ? [h.cup[0], h.cup[1]] : [m.ball.x, m.ball.z];
      let tx = pick.x, tz = pick.z, distance = Math.hypot(end[0] - tx, end[1] - tz);
      const dx = tx - b0.x, dz = tz - b0.z;
      const dirErr = shot ? angle(dx, dz, Math.sin(shot.heading), -Math.cos(shot.heading)) : 180;
      const row = {
        px: [r2(p.x / W), r2(p.y / H)], hole: spec.id, kind: pick.kind, sky: false,
        at: [r2(pick.x), r2(h.height(pick.x, pick.z, 0)), r2(pick.z)],
        end: [r2(end[0]), 0, r2(end[1])],
        miss: shot ? r2(distance) : null, launchMs: moved ? launchMs : -1, clickMs: r2(clickMs),
        moved, how, status: "fail", through: null,
      };
      let ok = false;
      if (shot && moved) {
        if (pick.kind === "cup") {
          ok = holed;
          row.status = ok ? "object" : "fail";
          row.reason = ok ? "clicked the cup; ball dropped in" : "clicked the cup; ball did not drop in";
        } else if (pick.kind === "outside") {
          [tx, tz] = contactAlong(h, b0.x, b0.z, tx, tz);
          distance = Math.hypot(end[0] - tx, end[1] - tz);
          ok = dirErr <= 1.5 && distance <= limit;
          row.status = ok ? "nearest" : "fail";
          row.nearest = [r2(tx), 0, r2(tz)];
          row.reason = "outside the lane; in the clicked direction to the lane edge (" + r2(distance) + " m from it)";
        } else if (pick.kind === "inside") {
          ok = dirErr <= 1.5 && distance <= limit;
          row.status = ok ? "ok" : "fail";
        } else {
          // blocked or tunnel: the ball must start in the clicked direction and then follow natural physics
          ok = dirErr <= 1.5 && (pick.kind === "tunnel" ? tunnel : true);
          row.status = ok ? "object" : "fail";
          row.reason = pick.kind === "tunnel"
            ? (tunnel ? "clicked tunnel entrance; ball went through the tunnel" : "clicked tunnel entrance; ball missed the tunnel")
            : "wall or obstacle in the clicked line; ball followed that line and bounced naturally";
        }
      }
      if (!ok && shot && moved && dirErr <= 2 && (pick.kind === "inside" || pick.kind === "outside")) {
        // Only a point that no strength can reach along this line is unreachable by physics.
        const heading = Math.atan2(tx - b0.x, -(tz - b0.z));
        let best = Infinity, bestSpeed = 0;
        const trial = (speed) => {
          const o = ph.tryShot(h, b0.x, b0.z, heading, speed, clock0);
          if (o.state === "water") return;
          const d = Math.hypot(o.x - tx, o.z - tz);
          if (d < best) { best = d; bestSpeed = speed; }
        };
        for (let speed = 0.3; speed <= ph.MAX_SPEED + 1e-9; speed += 0.1) trial(speed);
        const centre = bestSpeed;
        for (let k = -4; k <= 4; k++) if (k) trial(Math.max(0.3, Math.min(ph.MAX_SPEED, centre + k * 0.02)));
        if (best > limit) {
          ok = true;
          row.status = "unreachable";
          row.bestReachable = r2(best);
          row.reason = pick.kind + " (" + r2(pick.x) + ", " + r2(pick.z) + "): direction error " + r2(dirErr) +
            " deg; best distance over a speed sweep " + r2(best) + " m; clicked putt ended " + r2(distance) + " m away";
        }
      }
      if (!ok && !row.reason) row.reason = spec.id + " " + pick.kind + ": direction error " + r2(dirErr) + " deg, ball " + m.ball.state;
      if (row.reason) row.reason = spec.id + ": " + row.reason;
      rows.push(row);
      mode.dispose?.();
    }
  }
  return rows;
}
