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
function retriever(scene: T.Scene) {
  const root = group(scene);
  const fur = 0xb65a20,
    cream = 0xffdb9c,
    chocolate = 0x512410;
  const torso = group(root);
  oval(torso, fur, 0, -0.55, 0, 0.68, 0.99, 0.5);
  oval(torso, cream, 0, -0.65, 0.33, 0.46, 0.74, 0.24);
  oval(torso, 0xcd2c20, 0, -0.16, 0.11, 0.67, 0.17, 0.55);
  oval(torso, gold, 0, -0.3, 0.68, 0.137, 0.15, 0.035);
  const head = group(torso, 0, 0.54, 0.32);
  oval(head, fur, 0, 0, 0, 0.87, 0.82, 0.68);
  oval(head, cream, 0, 0.22, 0.52, 0.23, 0.55, 0.15);
  const jaw = group(head, 0, -0.31, 0.61);
  oval(jaw, cream, 0, -0.14, 0, 0.48, 0.33, 0.22);
  oval(jaw, 0x390e19, 0, -0.1, 0.12, 0.43, 0.315, 0.16);
  oval(jaw, 0xfd687d, 0, -0.29, 0.245, 0.225, 0.147, 0.076);
  const sides = [-1, 1].map((s) => {
    const ear = group(head, s * 0.67, 0.43, 0);
    oval(ear, chocolate, s * 0.27, -0.32, 0, 0.312, 0.64, 0.237).rotation.z =
      s * 0.48;
    oval(ear, 0x733211, s * 0.42, -0.63, 0.02, 0.297, 0.355, 0.24);
    const eye = group(head, s * 0.324, 0.16, 0.598);
    oval(eye, white, 0, 0, 0, 0.211, 0.255, 0.102);
    oval(eye, 0x452010, -s * 0.029, 0, 0.075, 0.146, 0.191, 0.083);
    oval(eye, dark, -s * 0.035, 0.001, 0.12, 0.104, 0.15, 0.062);
    oval(eye, white, -0.066, 0.071, 0.18, 0.042, 0.042, 0.019, true);
    const brow = oval(
      head,
      chocolate,
      s * 0.35,
      0.46,
      0.525,
      0.179,
      0.05,
      0.056,
    );
    brow.rotation.z = -s * 0.18;
    oval(head, cream, s * 0.241, -0.158, 0.693, 0.354, 0.249, 0.23);
    for (let i = 0; i < 3; i++)
      oval(
        head,
        0x7d4827,
        s * (0.29 + i * 0.067),
        -0.185 + 0.045 * (i % 2),
        0.914 - i * 0.017,
        0.017,
        0.017,
        0.018,
      );
    const arm = group(torso, s * 0.466, -0.5, 0.21);
    oval(arm, fur, 0, 0.395, 0, 0.21, 0.56, 0.219);
    const paw = group(arm, 0, 0.84, 0.184);
    oval(paw, fur, 0, 0, 0, 0.282, 0.276, 0.23);
    for (let i = -1; i < 2; i++)
      oval(paw, cream, i * 0.15, 0.095, 0.15, 0.113, 0.154, 0.119);
    return { s, ear, eye, arm, paw };
  });
  oval(head, 0x281a1c, 0, -0.05, 0.924, 0.254, 0.166, 0.151);
  oval(head, 0x796a61, -0.064, 0.015, 1.056, 0.073, 0.028, 0.021);
  const catchBird = [mallard(scene, 0), mallard(scene, 3)];
  for (const bird of catchBird) {
    root.add(bird.root);
    bird.root.scale.setScalar(0.765);
    bird.wings[0].rotation.x = -0.48;
    bird.wings[1].rotation.x = 0.67;
  }
  const grass = group(scene, 0, -4.52, 9);
  for (let i = 0; i < 86; i++) {
    const h = 0.29 + Math.sin(i * 37) ** 2 * 0.56;
    const blade = new T.Mesh(
      new T.ConeGeometry(0.047, h, 4),
      new T.MeshStandardMaterial({
        color: [0x687a14, 0x99a22c, 0x3e6512, 0xdbb941][i % 4],
      }),
    );
    blade.position.set((i - 43) * 0.061, h * 0.39, (i % 3) * 0.06);
    blade.rotation.z = Math.sin(i * 12) * 0.55;
    grass.add(blade);
  }
  let elapsed = 3;
  let caught = false;
  function reset() {
    elapsed = 3;
    root.visible = grass.visible = false;
  }
  function react(b: Bird | null) {
    elapsed = 0;
    caught = !!b;
    catchBird.forEach(
      (v, i) => (v.root.visible = !!b && i === (b.id === 3 ? 1 : 0)),
    );
  }
  function update(dt: number, width: number) {
    elapsed += dt;
    if (elapsed >= 2.15) {
      reset();
      return;
    }
    root.visible = grass.visible = true;
    const t = elapsed;
    const lift =
      1 -
      Math.pow(1 - Math.min(1, t / 0.36), 3) -
      Math.pow(Math.max(0, (t - 1.69) / 0.46), 2);
    const chuckle = Math.sin(21 * t);
    const bounce = caught ? 0.075 * Math.sin(7 * t) : 0.14 * chuckle;
    const scale = Math.min(1.13, width / 5);
    root.scale.setScalar(scale);
    root.position.set(-width * 0.49, -6.8 + lift * 4.27 + bounce, 6);
    grass.position.x = root.position.x;
    grass.scale.set(scale, lift, 1);
    torso.rotation.z = caught
      ? -0.08 + 0.05 * Math.sin(5 * t)
      : 0.09 * Math.sin(13 * t);
    head.rotation.z = caught ? 0.14 : -0.1 + 0.1 * chuckle;
    head.rotation.x = caught ? -0.06 : -0.14 + 0.16 * chuckle;
    jaw.position.y = -0.31 + (caught ? 0.05 : -0.04 + 0.095 * chuckle);
    for (const { s, ear, eye, arm, paw } of sides) {
      ear.rotation.z =
        s * (0.25 + 0.27 * Math.sin(12 * t) + Math.max(0, 1 - t * 3));
      eye.scale.y = caught ? 1 : 0.065;
      eye.rotation.z = caught ? 0 : s * 0.25;
      arm.position.z = caught ? 0.24 : 1.55;
      arm.rotation.z = caught
        ? s === 1
          ? -0.86 + 0.09 * Math.sin(6 * t)
          : 2 + 0.2 * Math.sin(7 * t)
        : s * 0.22;
      paw.position.y = caught ? 0.93 : 0.79 + 0.06 * chuckle;
    }
    const hand = sides[1].paw;
    for (const bird of catchBird) {
      hand.getWorldPosition(bird.root.position);
      root.worldToLocal(bird.root.position);
      bird.root.position.add(new V(0.22, 0.31, 0.11));
      bird.root.rotation.z = 0.1 * Math.sin(t * 7);
    }
  }
  reset();
  return { reset, react, update };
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
export class DuckHuntMode implements GameMode {
  readonly id = "duck-hunt";
  readonly scene = new T.Scene();
  readonly camera = new T.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 80);
  private ctx: ModeContext;
  private hud = document.createElement("div");
  private birds = Array.from({ length: 4 }, (_, i) => mallard(this.scene, i));
  private dog = retriever(this.scene);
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
    this.dog.reset();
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
      "DUCK HUNT    •    " +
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
    this.dog.react(b);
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
        "Ha ha! • Sikta närmare flocken",
        "Ha ha! • Aim closer to the flock",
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
    this.dog.update(dt, this.width);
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
