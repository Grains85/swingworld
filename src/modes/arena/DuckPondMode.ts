import * as T from "three";
import { L } from "../../i18n/index";
import { getPlayerProfile } from "../../core/playerProfile";
import { ballOffsetNdcX } from "../../core/ballOffset";
import type { ShotEvent } from "../../core/events";
import type { GameMode, ModeContext } from "../types";
import { disposeObject3D } from "../shared/golfBallMesh";

const total = 12;
const gold = 0xffb52c;
const white = 0xfff9e9;
const dark = 0x171929;
const V = T.Vector3;
function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const node = new T.Group();
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}
function oval(
  parent: T.Object3D,
  c: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  glow = false,
) {
  const m = new T.Mesh(
    new T.SphereGeometry(1, 20, 14),
    glow
      ? new T.MeshBasicMaterial({ color: c, toneMapped: false })
      : new T.MeshStandardMaterial({ color: c, roughness: 0.55 }),
  );
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  parent.add(m);
  return m;
}
function mallard(scene: T.Scene, id: number) {
  const root = group(scene);
  const emerald = id === 3 ? 0x195d74 : 0x006246;
  const chest = id === 3 ? 0xbc5824 : 0x953711;
  oval(root, 0xe2ddd1, 0, 0, 0, 0.76, 0.35, 0.34);
  oval(root, 0x443936, -0.51, 0.1, 0, 0.42, 0.23, 0.26);
  oval(root, white, -0.69, 0.06, 0, 0.29, 0.135, 0.21);
  oval(root, dark, -0.88, 0.13, 0, 0.26, 0.08, 0.15).rotation.z = -0.29;
  oval(root, chest, 0.41, 0.035, 0, 0.405, 0.345, 0.33);
  oval(root, white, 0.58, 0.21, 0, 0.23, 0.255, 0.287);
  oval(root, emerald, 0.69, 0.32, 0, 0.248, 0.278, 0.285);
  oval(root, emerald, 0.84, 0.48, 0, 0.345, 0.319, 0.328);
  oval(root, 0xf78709, 1.19, 0.405, 0, 0.294, 0.081, 0.174);
  oval(root, gold, 1.185, 0.444, 0, 0.291, 0.083, 0.162);
  oval(root, 0x633626, 1.225, 0.49, 0.136, 0.028, 0.012, 0.014);
  oval(root, 0xdaa649, 0.946, 0.548, 0.304, 0.085, 0.092, 0.032);
  oval(root, dark, 0.948, 0.552, 0.319, 0.073, 0.08, 0.03);
  oval(root, white, 0.975, 0.586, 0.35, 0.023, 0.023, 0.01, true);
  for (const s of [-1, 1]) {
    oval(
      root,
      0xed760d,
      -0.58,
      -0.21,
      s * 0.125,
      0.22,
      0.036,
      0.048,
    ).rotation.z = 0.22;
    oval(root, 0xff9836, -0.805, -0.246, s * 0.125, 0.122, 0.058, 0.068);
  }
  const wings = [-1, 1].map((s) => {
    const wing = group(root, -0.025, 0.09, s * 0.21);
    oval(wing, 0x68594e, -0.11, 0.03, s * 0.37, 0.45, 0.147, 0.55);
    for (let j = 0; j < 9; j++) {
      const t = j / 8;
      const feather = oval(
        wing,
        j < 4 ? 0x383740 : 0x534d48,
        -0.69 + t * 0.69,
        0,
        s * (0.63 + t * 0.35),
        0.105,
        0.056,
        0.55,
      );
      feather.rotation.y = s * (-0.83 + t * 0.59);
    }
    oval(wing, white, -0.362, 0.02, s * 0.626, 0.285, 0.145, 0.32);
    oval(wing, 0x244eb3, -0.338, 0.032, s * 0.629, 0.21, 0.156, 0.257);
    oval(wing, 0x877967, -0.057, 0.05, s * 0.47, 0.35, 0.164, 0.46);
    return wing;
  });
  return { root, wings, id, delay: 0, dir: id % 2 ? -1 : 1 };
}
type Bird = ReturnType<typeof mallard>;
// The retriever is in front of the flock, behind a fringe of meadow grass.
/** The pond's own band: a frog in a straw hat on a lily pad. A hit makes him blow his horn, a miss puffs him up. */
function frog(scene: T.Scene) {
  const root = group(scene);
  const green = 0x5fae3a,
    light = 0xd9e88a,
    brass = 0xf0b030;
  oval(root, 0x3f8a3a, 0, -1.02, 0, 1.75, 0.13, 0.8);
  oval(root, 0x6fb84e, 0, -0.95, 0.05, 1.6, 0.1, 0.72);
  oval(root, 0xff9ac4, 1.28, -0.72, 0.3, 0.27, 0.22, 0.24);
  oval(root, 0xfff0a8, 1.28, -0.6, 0.38, 0.13, 0.11, 0.12);
  for (const s of [-1, 1]) {
    oval(root, green, s * 0.62, -0.66, 0.1, 0.42, 0.36, 0.42);
    oval(root, light, s * 0.78, -0.92, 0.42, 0.34, 0.09, 0.26);
  }
  const body = group(root);
  oval(body, green, 0, -0.35, 0, 0.62, 0.6, 0.5);
  oval(body, light, 0, -0.38, 0.22, 0.47, 0.5, 0.36);
  oval(body, 0x2f6fc0, 0, 0.04, 0.42, 0.2, 0.11, 0.1);
  const head = group(body, 0, 0.42, 0.1);
  oval(head, green, 0, 0, 0, 0.74, 0.46, 0.52);
  const throat = oval(head, light, 0, -0.17, 0.14, 0.6, 0.3, 0.43);
  oval(head, 0x7a2f3a, 0, -0.06, 0.53, 0.32, 0.035, 0.05);
  const lids = [-1, 1].map((s) => {
    oval(head, green, s * 0.4, 0.36, 0.1, 0.25, 0.27, 0.24);
    oval(head, white, s * 0.41, 0.38, 0.26, 0.17, 0.19, 0.12);
    oval(head, dark, s * 0.4, 0.38, 0.36, 0.08, 0.11, 0.05);
    return oval(head, green, s * 0.41, 0.5, 0.3, 0.2, 0.13, 0.14);
  });
  const hat = group(head, 0, 0.62, -0.02);
  oval(hat, 0xf2d27a, 0, 0, 0, 0.72, 0.06, 0.5);
  oval(hat, 0xf2d27a, 0, 0.16, 0, 0.4, 0.24, 0.34);
  oval(hat, 0xd8433c, 0, 0.08, 0, 0.42, 0.07, 0.36);
  const horn = group(body, 0.28, 0.24, 0.62);
  const tube = new T.Mesh(new T.CylinderGeometry(0.06, 0.05, 0.85, 14), new T.MeshStandardMaterial({ color: brass, roughness: 0.25, metalness: 0.6 }));
  tube.position.y = 0.42;
  const bell = new T.Mesh(new T.CylinderGeometry(0.33, 0.06, 0.36, 24, 1, true), new T.MeshStandardMaterial({ color: brass, roughness: 0.25, metalness: 0.6, side: T.DoubleSide }));
  bell.position.y = 0.98;
  horn.add(tube, bell);
  const arms = [-1, 1].map((s) => oval(body, green, s * 0.55, -0.12, 0.35, 0.15, 0.4, 0.16));
  const notes = [0, 1, 2].map((i) => {
    const n = group(scene);
    oval(n, [0xffd23f, 0xff7ab0, 0x7fe0ff][i], 0, 0, 0, 0.17, 0.12, 0.1, true).rotation.z = 0.4;
    oval(n, [0xffd23f, 0xff7ab0, 0x7fe0ff][i], 0.14, 0.27, 0, 0.028, 0.29, 0.03, true);
    oval(n, [0xffd23f, 0xff7ab0, 0x7fe0ff][i], 0.24, 0.5, 0, 0.12, 0.05, 0.03, true).rotation.z = -0.5;
    n.visible = false;
    return n;
  });
  let clock = 0;
  let since = 9;
  let happy = false;
  return {
    reset() {
      since = 9;
    },
    react(hit: boolean) {
      since = 0;
      happy = hit;
    },
    update(dt: number, width: number) {
      clock += dt;
      since += dt;
      const on = Math.max(0, 1 - since / 2);
      const play = happy ? on : 0;
      const sulk = happy ? 0 : on;
      const size = Math.min(0.92, width / 7.4);
      root.scale.setScalar(size);
      root.position.set(-width * 0.7, -2.95 + Math.sin(clock * 1.1) * 0.05, 6);
      root.rotation.z = Math.sin(clock * 0.9) * 0.025;
      body.position.y = Math.abs(Math.sin(since * 9)) * 0.14 * play;
      const puff = 1 + 0.55 * sulk * (0.6 + 0.4 * Math.sin(since * 9)) + 0.05 * Math.sin(clock * 3);
      throat.scale.set(0.6 * puff, 0.3 * puff, 0.43 * puff);
      head.rotation.z = play * 0.12 * Math.sin(since * 9) - sulk * 0.12;
      hat.position.y = 0.62 + play * Math.max(0, Math.sin(since * 4.5)) * 0.5;
      const blink = clock % 3.4 < 0.13;
      for (const lid of lids) lid.position.y = blink ? 0.4 : 0.57 - sulk * 0.1;
      horn.rotation.z = -1.5 + play * 1.05;
      horn.position.y = -0.2 + Math.min(1, play * 4) * 0.5;
      arms[1].rotation.z = 0.3 + Math.min(1, play * 4) * 0.7;
      arms[0].rotation.z = -0.3 - play * 0.5 * Math.abs(Math.sin(since * 9));
      notes.forEach((n, i) => {
        const t = since - 0.12 - i * 0.28;
        n.visible = happy && t > 0 && t < 1.3;
        n.position.set(root.position.x + (1.1 + t * 1.2 + i * 0.1) * size, root.position.y + (1.0 + t * 1.5) * size, 7);
        n.rotation.z = Math.sin(t * 7) * 0.3;
        n.scale.setScalar(size * (1.2 - t * 0.5));
      });
    },
  };
}
function reticle(scene: T.Scene) {
  const g = group(scene);
  for (let i = 0; i < 4; i++) {
    const arc = new T.Mesh(
      new T.RingGeometry(0.93, 0.975, 24, 1, (i * Math.PI) / 2 + 0.24, 1.09),
      new T.MeshBasicMaterial({ color: 0xffe26e, toneMapped: false }),
    );
    g.add(arc);
  }
  return g;
}
export class DuckPondMode implements GameMode {
  readonly id = "duck-pond";
  readonly scene = new T.Scene();
  readonly camera = new T.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 80);
  private ctx: ModeContext;
  private hud = document.createElement("div");
  private birds = Array.from({ length: 4 }, (_, i) => mallard(this.scene, i));
  private frog = frog(this.scene);
  private missile = group(this.scene);
  private lock = reticle(this.scene);
  private trail = Array.from({ length: 22 }, (_, i) =>
    oval(this.scene, i < 5 ? 0xffab15 : 0xfff9dc, 0, 0, 0, 0.1, 0.1, 0.1, true),
  );
  private sparks = Array.from({ length: 36 }, (_, i) =>
    oval(this.scene, i % 2 ? gold : white, 0, 0, 0, 0.04, 0.04, 0.04, true),
  );
  private aim = new V();
  private target: Bird | null = null;
  private time = 0;
  private flight = 0;
  private shots = 0;
  private score = 0;
  private hits = 0;
  private streak = 0;
  private bonus = false;
  private flash = 0;
  private message = "";
  private origin = new V(0, -4.35, 3);
  private width = 8;
  private done = false;
  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.camera.position.z = 20;
    this.scene.userData.flat = true;
    const sky = new T.TextureLoader().load("/assets/arenas/duck-marsh.webp");
    sky.colorSpace = T.SRGBColorSpace;
    this.scene.background = sky;
    const sun = new T.DirectionalLight(0xffefcf, 3);
    sun.position.set(6, 7, 3);
    const rim = new T.DirectionalLight(0xffd987, 4);
    rim.position.set(3, 3, -4);
    this.scene.add(sun, rim, new T.HemisphereLight(0xe4f6ff, 0xded7cd, 1.65));
    oval(this.missile, white, 0, 0, 0, 0.42, 0.124, 0.124);
    oval(this.missile, 0xff4816, 0.265, 0, 0, 0.182, 0.105, 0.106);
    oval(this.missile, dark, -0.249, 0, 0, 0.109, 0.13, 0.132);
    for (const side of [-1, 1])
      oval(
        this.missile,
        0xff5718,
        -0.275,
        side * 0.118,
        0,
        0.158,
        0.066,
        0.048,
      ).rotation.z = -side * 0.58;
    oval(this.missile, gold, -0.51, 0, 0, 0.264, 0.084, 0.085, true);
    oval(this.missile, white, -0.438, 0, 0.05, 0.18, 0.061, 0.063, true);
    this.hud.style.cssText =
      "position:fixed;top:3%;left:50%;transform:translateX(-50%);border-radius:24px;color:#fff;padding:10px 24px;pointer-events:none;background:linear-gradient(105deg,#071d2df2,#12354be8);box-shadow:0 6px 22px #05233533,inset 0 0 0 1px #ffffff42;white-space:pre;font:800 clamp(12px,1.45vw,22px) system-ui;letter-spacing:.04em;text-align:center";
  }
  start() {
    document.body.append(this.hud);
    this.restart();
  }
  restart() {
    this.time =
      this.score =
      this.shots =
      this.hits =
      this.flight =
      this.streak =
      this.flash =
        0;
    this.frog.reset();
    this.done = false;
    this.target = null;
    this.message = "";
    this.birds.forEach((b, i) => {
      b.delay = 0;
      b.dir = i % 2 ? -1 : 1;
      b.root.position.x = this.width * [-0.64, -0.21, 0.23, 0.65][i];
    });
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.update(0);
    this.status();
  }
  private status() {
    this.hud.textContent =
      L("ANDJAKTEN", "DUCK POND") + "    •    " +
      this.score +
      " p    /    " +
      (total - this.shots) +
      L(" kvar", " left") +
      L("    Svit ", "    Streak ") +
      this.streak;
    this.ctx.setHint(
      this.done
        ? L("Slå eller klicka för ny runda", "Swing or click to play again")
        : this.message ||
            L(
              "Slå eller klicka nära en and • Direktträff ger dubbelt",
              "Swing or click near a duck • Direct hits score double",
            ),
    );
  }
  gates() {
    return { ready: true, shot: !this.flight };
  }
  onBallReady() {}
  onImpact() {}
  onShot(e: ShotEvent) {
    this.fire(
      T.MathUtils.clamp(e.direction / 0.29, -1, 1) * this.width,
      T.MathUtils.clamp(
        ((e.launchAngle ?? e.loft * 0.55) - 0.22) * 6 + 0.54,
        -1.7,
        2.8,
      ),
    );
  }
  onCanvasPointer(e: PointerEvent) {
    const r = this.ctx.renderer.domElement.getBoundingClientRect();
    this.fire(
      (((e.clientX - r.left) / r.width) * 2 - 1 - ballOffsetNdcX()) * this.width,
      4.5 - (9 * (e.clientY - r.top)) / r.height,
    );
    return true;
  }
  private fire(x: number, y: number) {
    if (this.done) {
      this.restart();
      return;
    }
    if (this.flight) return;
    this.aim.set(x, y, 3);
    this.target = null;
    let best = Infinity;
    for (const b of this.birds) {
      if (!b.root.visible) continue;
      const d = Math.hypot(
        ((b.root.position.x - x) * 8) / this.width,
        (b.root.position.y - y) * 0.84,
      );
      if (d < best) {
        best = d;
        this.target = b;
      }
    }
    if (best > (getPlayerProfile() === "kids" ? 4.8 : 3.35)) this.target = null;
    this.bonus = best < 0.88;
    this.shots++;
    this.flight = 0.72;
    this.missile.position.copy(this.origin);
    this.trail.forEach((p) => p.position.copy(this.origin));
    this.message = this.target
      ? L("Mål låst", "Target locked")
      : L("Fri bana", "Free flight");
    this.status();
    this.ctx.audio.whoosh();
  }
  private impact() {
    const b = this.target;
    this.frog.react(b !== null);
    if (b) {
      this.hits++;
      this.streak++;
      const pts = (this.bonus ? 200 : 100) + Math.min(5, this.streak - 1) * 20;
      this.score += pts;
      this.message =
        (this.bonus ? L("Fullträff! ", "Bullseye! ") : L("Träff! ", "Hit! ")) +
        "+" +
        pts;
      this.ctx.audio.sparkle();
      this.flash = 0.75;
      this.sparks.forEach((p) => p.position.copy(this.missile.position));
      b.delay = 2.15;
      b.root.visible = false;
      this.target = null;
    } else {
      this.streak = 0;
      this.message = L(
        "Nära! • Sikta närmare flocken",
        "Close! • Aim nearer to the flock",
      );
      this.ctx.audio.retry();
    }
    if (this.shots === total) {
      this.done = true;
      this.ctx.showResults(
        true,
        this.hits +
          "/" +
          total +
          L(" träffar • ", " hits • ") +
          this.score +
          " p",
      );
    }
    this.status();
  }
  update(dt: number) {
    this.time += dt;
    this.frog.update(dt, this.width);
    for (const b of this.birds) {
      const { root, id, dir } = b;
      if (b.delay > 0) {
        b.delay -= dt;
        if (b.delay > 0) continue;
        root.position.x = -dir * this.width * 0.855;
      }
      root.visible = true;
      root.position.x +=
        (dir * dt * (1.12 + 0.15 * id + 0.035 * this.shots) * this.width) / 8;
      if (Math.abs(root.position.x) > 0.855 * this.width) {
        root.position.x = dir * this.width * 0.855;
        b.dir = -dir;
      }
      const t = this.time * (0.85 + id * 0.06) + id * 2.7;
      root.position.y =
        [2.25, -1.32, 1.05, -0.15][id] +
        0.37 * Math.sin(t) +
        0.15 * Math.sin(t * 2.3);
      root.position.z = id * 0.45;
      const size = (0.78 + 0.065 * id) * Math.min(1, this.width / 7);
      root.scale.set(b.dir * size, size, size);
      root.rotation.z = b.dir * (0.14 * Math.cos(t) + 0.04);
      root.rotation.y = 0.24;
      const flap = Math.sin(this.time * (8 + id * 0.54) + id) * 0.99 + 0.19;
      b.wings[0].rotation.x = flap + 0.17;
      b.wings[1].rotation.x = -flap + 0.16;
    }
    if (this.flight) {
      this.flight = Math.max(0, this.flight - dt);
      const k = 1 - this.flight / 0.72;
      const end = this.target
        ? this.target.root.position.clone().setZ(3)
        : this.aim;
      const control = this.aim.clone().lerp(this.origin, 0.18);
      control.x += this.aim.x > 0 ? 1.1 : -1.1;
      const prev = this.missile.position.clone();
      this.missile.position
        .lerpVectors(this.origin, control, k)
        .lerp(control.clone().lerp(end, k), k);
      this.missile.rotation.z = Math.atan2(
        this.missile.position.y - prev.y,
        this.missile.position.x - prev.x,
      );
      for (let i = this.trail.length - 1; i >= 0; i--) {
        const p = this.trail[i];
        p.position.copy(i ? this.trail[i - 1].position : prev);
        p.scale.setScalar(0.105 * (1 - i / this.trail.length));
      }
      this.lock.position.copy(end).setZ(4);
      this.lock.rotation.z += dt * 3;
      this.lock.scale.setScalar(1.7 - 0.64 * k);
      if (!this.flight) this.impact();
    }
    this.missile.visible = !!this.flight;
    this.lock.visible = !!this.target;
    this.trail.forEach((p) => (p.visible = !!this.flight));
    this.flash = Math.max(0, this.flash - dt);
    this.sparks.forEach((p, i) => {
      p.visible = this.flash > 0;
      if (p.visible) {
        p.position.x += dt * Math.cos(i * 2.4) * (1 + (i % 5));
        p.position.y +=
          dt * (Math.sin(i * 2.4) * (1 + (i % 5)) - 3 + 5 * this.flash);
        p.scale.set(0.04 * this.flash, 0.22 * this.flash, 0.04);
        p.rotation.z = i * 2.4 + this.time * 6;
      }
    });
  }
  resize(w: number, h: number) {
    this.width = (4.5 * w) / Math.max(1, h);
    this.camera.left = -this.width;
    this.camera.right = this.width;
    this.camera.updateProjectionMatrix();
  }
  render(r: T.WebGLRenderer) {
    r.render(this.scene, this.camera);
  }
  dispose() {
    this.hud.remove();
    (this.scene.background as T.Texture).dispose();
    disposeObject3D(this.scene);
  }
}
