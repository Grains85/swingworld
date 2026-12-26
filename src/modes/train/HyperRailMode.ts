import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { GameMode, ModeContext } from "../types";
import type { ShotEvent } from "../../core/events";
import { applyBallOffsetToCamera, ballOffsetNdcX } from "../../core/ballOffset";
import { L } from "../../i18n/index";
import { disposeObject3D, createGolfBall } from "../shared/golfBallMesh";

const robots = [
  ["Nova", 1, 0xff6405],
  ["Manta", 1, 0x04cbbb],
  ["Bolt", 2, 0x165bff],
  ["Bumble", 1, 0xffc010],
  ["Kraken", 2, 0x9443ff],
  ["Panda", 2, 0x263552],
  ["Cobra", 1, 0x71dd27],
  ["Atlas", 3, 0xff3682],
  ["Frost", 2, 0x04bfff],
  ["Titan", 3, 0xe52316],
] as const;
const white = 0xf5faff,
  ink = 0x102039,
  orange = 0xff6911;
const group = (parent: T.Object3D, x = 0, y = 0, z = 0) => {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
function part(
  parent: T.Object3D,
  color: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  shape = "box",
  lit = false,
) {
  const geo =
    shape === "orb"
      ? new T.SphereGeometry(0.5, 32, 20)
      : shape === "armor"
        ? new RoundedBoxGeometry(1, 1, 1, 3, 0.23)
        : new T.BoxGeometry();
  const mat = lit
    ? new T.MeshBasicMaterial({ color })
    : new T.MeshPhongMaterial({ color, shininess: 65, specular: 0x787878 });
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  parent.add(m);
  return m;
}
function robot(parent: T.Object3D, i: number) {
  const [, hp, c] = robots[i];
  const g = group(parent),
    shell = i === 0 ? white : c;
  const broad = hp === 3;
  part(g, ink, 0, 0, 0, 3.8, 3.25, 2.1, "orb");
  part(
    g,
    shell,
    0,
    0,
    0.2,
    broad ? 4.7 : 3.85,
    3.12,
    2.35,
    i === 0 || i === 3 ? "orb" : "armor",
  );
  part(g, shell, 0, 1.67, 0, 2.4, 1.53, 1.94, "armor");
  part(g, ink, 0, 1.65, 0.72, 2.18, 1.05, 0.74, "armor");
  for (const s of [-1, 1]) {
    const arm = group(g, s * (broad ? 2.54 : 2.08), 0.27, 0);
    part(
      g,
      0xffc31c,
      s * 0.51,
      1.68,
      1.107,
      0.66,
      0.18,
      0.09,
      "armor",
      true,
    ).rotation.z = s * 0.28;
    part(g, c, s * 1.15, 1.8, 0, 0.38, 0.84, 0.83, "armor");
    part(arm, ink, 0, -0.44, 0, 0.9, 2, 1, "armor");
    part(arm, shell, 0, 0.36, 0, 1.42, 1.46, 1.8, "orb");
    part(arm, c, s * 0.15, -0.94, 0.37, 1.28, 1.37, 1.59, "armor");
    part(arm, ink, s * 0.15, -0.98, 1.1, 0.98, 0.98, 0.42, "orb");
    part(arm, 0xffac00, s * 0.15, -0.98, 1.32, 0.56, 0.56, 0.07, "orb", true);
    part(g, ink, s * 0.99, -1.49, 0, 1.04, 1.24, 1.12, "armor");
    part(g, c, s * 1.05, -1.96, 0.14, 1.27, 0.79, 1.7, "armor");
    part(g, 0x57faff, s * 1.05, -2.36, 0.13, 0.86, 0.19, 0.91, "orb", true);
    switch (i) {
      case 0:
        part(g, c, s * 1.17, 2.16, 0, 0.2, 1.08, 0.32, "armor").rotation.z =
          -s * 0.48;
        break;
      case 1:
        for (let k = 0; k < 3; k++)
          part(
            g,
            k === 1 ? white : c,
            s * (2.85 - k * 0.19),
            1.27 - k * 0.43,
            -0.65,
            3,
            0.42,
            0.55,
            "armor",
          ).rotation.z = s * 0.45;
        break;
      case 2:
        part(g, white, s * 1.16, -1.89, 1, 0.95, 0.23, 0.12);
        break;
      case 3:
        part(g, ink, s * 0.77, 2.52, 0, 0.13, 0.94, 0.13);
        part(g, c, s * 0.77, 3, 0, 0.48, 0.48, 0.48, "orb");
        part(g, white, s * 2.35, 1.5, -1, 2.65, 1.32, 0.37, "orb").rotation.z =
          s * 0.73;
        break;
      case 4:
        for (let k = 0; k < 12; k++)
          part(
            g,
            k % 2 ? c : white,
            s * (2.15 + 0.12 * k),
            -1.6 + Math.sin(k * 0.42),
            0.38,
            0.49,
            0.5,
            0.5,
            "orb",
          );
        break;
      case 5:
        part(g, ink, s * 1, 2.35, 0, 1, 1, 0.84, "orb");
        part(g, white, s * 0.99, 0.03, 1.39, 1.5, 2.7, 0.3, "orb");
        break;
      case 6:
        part(g, c, s * 1.62, 1.17, -0.87, 2.3, 3.43, 0.67, "orb").rotation.z =
          -s * 0.48;
        part(g, white, s * 0.76, 1.04, 1.1, 0.24, 0.63, 0.24, "armor");
        break;
      case 7:
        part(g, ink, s * 2.77, 0.7, -0.82, 0.9, 3.8, 1, "armor");
        part(g, c, s * 2.77, 2.5, -0.82, 1, 0.55, 1, "armor");
        break;
      case 8:
        for (let j = 0; j < 4; j++)
          part(
            g,
            j % 2 ? white : c,
            s * (0.3 + j * 0.58),
            2.18 - j * 0.18,
            -0.59,
            0.48,
            1.85,
            0.56,
            "armor",
          ).rotation.z = -s * j * 0.28;
        break;
      case 9:
        for (let j = 0; j < 4; j++)
          part(
            g,
            j === 0 ? c : ink,
            s * (1.9 + j * 0.46),
            -1.62,
            1.51,
            0.44,
            1.23,
            0.86,
            "armor",
          );
        break;
    }
  }
  if (i === 5) part(g, white, 0, 1.71, -0.07, 2.56, 1.66, 1.8, "armor");
  const targets: T.Group[] = [];
  for (let k = 0; k < hp; k++) {
    const center = hp === 1 || k === 2;
    const t = group(
      g,
      center ? 0 : (k ? 1 : -1) * 1.58,
      center ? (hp === 1 ? -0.14 : -0.67) : 0.53,
      1.58,
    );
    t.userData.target = true;
    t.scale.setScalar(hp === 1 ? 1.18 : 0.78);
    [ink, orange, 0xffed51, 0xff8500, 0xfff494].forEach((col, j) => {
      const r = [2.19, 1.98, 1.68, 1.42, 0.65][j];
      part(t, col, 0, 0, j * 0.067, r, r, 0.16, "orb", j > 0);
    });
    targets.push(t);
  }
  g.visible = false;
  return { g, targets };
}

export class HyperRailMode implements GameMode {
  readonly id = "hyper-rail";
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(52, 1, 0.1, 350);
  private ctx: ModeContext;
  private track = group(this.scene);
  private bots = robots.map((_, i) => robot(this.scene, i));
  private hud = document.createElement("div");
  private ball = createGolfBall(0.18);
  private streak = part(
    this.scene,
    0x35efff,
    0,
    0,
    0,
    0.08,
    0.08,
    1,
    "orb",
    true,
  );
  private debris = Array.from({ length: 44 }, (_, i) =>
    part(
      this.scene,
      [white, orange, ink, 0xffde35][i % 4],
      0,
      0,
      0,
      0.21,
      0.15,
      0.25,
    ),
  );
  private phase: "run" | "fight" | "done" = "run";
  private time = 0;
  private clock = 0;
  private distance = 0;
  private index = 0;
  private hp = 0;
  private points = 0;
  private kills = 0;
  private shots = 0;
  private flight = 0;
  private aim = new T.Vector2();
  private message = "";
  private burst = 0;
  private readonly bay = typeof Image === "undefined" ? null
    : new T.TextureLoader().load("/assets/arenas/hyper-rail-bay.webp");
  private express = group(this.scene, -6, -2, 0);
  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.scene.userData.flat = true;
    if (this.bay) this.bay.colorSpace = T.SRGBColorSpace;
    this.scene.background = this.bay ?? new T.Color(0x54c5ff);
    this.scene.fog = new T.Fog(0xffcebc, 28, 158);
    this.scene.add(new T.HemisphereLight(0xfffaff, 0x88aaff, 1.45));
    const sun = new T.DirectionalLight(0xffe6bf, 2.05);
    sun.position.set(-5, 9, 5);
    this.scene.add(sun);
    this.camera.position.z = 9;
    this.scene.add(this.ball);
    // Shared facade on the moving towers keeps the number of draw calls constant.
    const windows = document.createElement("canvas");
    windows.width = 128;
    windows.height = 256;
    const glass = windows.getContext("2d");
    if (glass) {
      glass.fillStyle = "#183860";
      glass.fillRect(0, 0, 128, 256);
      const shades = ["#467cb0", "#729ccc", "#ffd9a1", "#336594", "#4d89b3"];
      for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 8; x++) {
          glass.fillStyle = shades[(x * 7 + y * y + x * y) % shades.length];
          glass.fillRect(16 * x + 1, y * 10 + 7, 14, 7);
        }
      }
    }
    const facade = new T.CanvasTexture(windows);
    facade.colorSpace = T.SRGBColorSpace;
    for (let i = 0; i < 24; i++) {
      const tile = group(this.track, 0, 0, -i * 8);
      part(tile, white, 0, -3.39, 0, 5.8, 1, 7.99);
      part(tile, orange, 0, -2.88, 0, 0.85, 0.05, 8);
      part(tile, white, -6, -3.8, 0, 4, 0.65, 8);
      for (const s of [-1, 1]) {
        part(tile, ink, s * 2.38, -2.87, 0, 0.27, 0.09, 8);
        part(tile, 0x00edff, s * 2.38, -2.81, 0, 0.13, 0.04, 7.7, "box", true);
        part(tile, white, s * 16, 1, 0, 2, 0.61, 8);
        part(tile, white, s * 16, -3, 0, 1, 8, 1);
        const h = 7 + 16 * (1 + Math.sin(i * 42 + s));
        const x = s * (25 + 8 * Math.cos(i * 13));
        part(tile, white, x, h / 2 - 7, 0, 6, h, 6, "armor");
        const tower = part(tile, white, x, h / 2 - 7, 0, 6.1, h * 0.83, 6.1, "armor");
        tower.material.map = facade;
        part(tile, white, x, h - 9, 0, 6.8, 0.46, 6.8);
        if (i % 3 === 0)
          part(tile, white, x * 1.7, 22 + (i % 5) * 3, 0, 22, 4, 10, "orb");
      }
    }
    part(this.express, white, 0, 0, 0, 3.6, 3.5, 13, "orb");
    part(this.express, ink, 0, 0.58, 0.35, 3.42, 2.55, 11.8, "orb");
    for (let i = 0; i < 6; i++) {
      part(this.express, white, 0, 0, -6 - i * 9, 3.55, 3.5, 8.95, "armor");
      part(this.express, ink, 0, 0.41, -6 - i * 9, 3.61, 1.14, 8.45, "armor");
      part(this.express, orange, 0, -0.51, -6 - i * 9, 3.62, 0.35, 9);
    }
    this.hud.style.cssText =
      "position:fixed;top:11%;left:50%;transform:translateX(-50%);background:#061f40de;color:white;border-radius:20px;padding:8px 20px;font:bold clamp(12px,1.6vw,24px) system-ui;white-space:nowrap;pointer-events:none;text-align:center";
  }
  start() {
    document.body.append(this.hud);
    this.restart();
  }
  restart() {
    this.index =
      this.kills =
      this.points =
      this.flight =
      this.burst =
      this.shots =
        0;
    this.phase = "run";
    this.time = 2;
    this.message = "HYPER RAIL";
    this.bots.forEach((b) => (b.g.visible = false));
    this.ctx.setHint(
      L(
        "Slå eller klicka på roboten • Lysande tavlor ger bonus",
        "Swing or click the robot • Glowing targets award bonuses",
      ),
    );
    this.update(0);
  }
  gates() {
    return {
      ready: true,
      shot: this.phase === "done" || (this.phase === "fight" && !this.flight),
    };
  }
  onImpact() {}
  onBallReady() {}
  onShot(e: ShotEvent) {
    this.fire(
      ballOffsetNdcX() + (Math.tan(e.direction) * 2) / this.camera.aspect,
      ((e.launchAngle ?? e.loft * 0.55) - 0.25) * 1.7,
    );
  }
  onCanvasPointer(e: PointerEvent) {
    const r = this.ctx.renderer.domElement.getBoundingClientRect();
    this.fire(
      ((e.clientX - r.left) * 2) / r.width - 1,
      1 - ((e.clientY - r.top) * 2) / r.height,
    );
    return true;
  }
  private fire(x: number, y: number) {
    if (this.phase === "done") {
      this.restart();
      return;
    }
    if (!this.gates().shot) return;
    this.aim.set(x, y);
    this.flight = 0.28;
    this.shots++;
    this.ctx.audio.hit();
  }
  private resolve() {
    const bot = this.bots[this.index];
    const ray = new T.Raycaster();
    bot.g.updateMatrixWorld(true);
    applyBallOffsetToCamera(this.camera);
    ray.setFromCamera(this.aim, this.camera);
    const hit = ray.intersectObject(bot.g)[0];
    const target = hit?.object.parent;
    const bonus = target?.userData.target && !target.userData.used;
    if (hit) {
      this.hp--;
      this.points += bonus ? 200 : 100;
      if (bonus) {
        target.userData.used = true;
        target.scale.multiplyScalar(0.63);
      }
      this.message = bonus ? "BONUS +200" : "+100";
    } else this.message = L("Miss", "Miss");
    if (!this.hp || this.shots === 3) this.advance();
  }
  private advance() {
    const bot = this.bots[this.index];
    bot.g.visible = false;
    if (!this.hp) {
      this.kills++;
      this.burst = 1;
      this.ctx.audio.collapse();
      this.debris.forEach((p, i) => {
        p.position.copy(bot.g.position);
        p.material.color.set(i % 3 ? robots[this.index][2] : white);
      });
    } else this.message = L("Undkom", "Escaped");
    this.index++;
    this.phase = this.index === robots.length ? "done" : "run";
    this.time = 5 + (this.index % 4);
    if (this.phase === "done")
      this.ctx.setHint(
        L(
          "Slå eller klicka för att spela igen",
          "Swing or click to play again",
        ),
      );
  }
  update(dt: number) {
    this.clock += dt;
    this.time -= dt;
    this.distance += dt * (this.phase === "fight" ? 4 : 40);
    this.track.children.forEach(
      (m, i) =>
        (m.position.z = 12 - ((i * 8 - (this.distance % 192) + 192) % 192)),
    );
    this.express.position.z = ((this.distance * 2 + 55) % 220) - 135;
    if (this.phase === "run" && this.time <= 0) {
      this.phase = "fight";
      this.hp = robots[this.index][1];
      this.time = this.hp * 8 + 4;
      this.shots = 0;
      this.message = "";
      const bot = this.bots[this.index];
      bot.g.visible = true;
      bot.targets.forEach((t) => {
        t.userData.used = false;
        t.scale.setScalar(this.hp === 1 ? 1.18 : 0.78);
      });
    }
    if (this.phase === "fight") {
      const bot = this.bots[this.index];
      const elapsed = robots[this.index][1] * 8 + 4 - this.time;
      bot.g.position.set(
        Math.sin(this.clock * 1.3) * 0.51,
        Math.sin(this.clock * 2) * 0.14,
        -1 * Math.max(0, 1 - elapsed * 2) ** 2 * 25,
      );
      bot.g.scale.setScalar(Math.min(1, this.camera.aspect * 0.8));
      if (this.flight) {
        this.flight = Math.max(0, this.flight - dt);
        const k = 1 - this.flight / 0.28;
        const start = new T.Vector3(0, -1.32, 6);
        const end = new T.Vector3(this.aim.x, this.aim.y, 0.5)
          .unproject(this.camera)
          .sub(this.camera.position);
        end.multiplyScalar(-7.5 / end.z).add(this.camera.position);
        this.ball.position.lerpVectors(start, end, k);
        this.streak.position.lerpVectors(start, this.ball.position, 0.5);
        this.streak.lookAt(end);
        this.streak.scale.z = start.distanceTo(this.ball.position);
        if (!this.flight) this.resolve();
      } else if (this.time <= 0) this.advance();
    }
    this.ball.visible = this.streak.visible = this.flight > 0;
    this.burst = Math.max(0, this.burst - dt);
    this.debris.forEach((p, i) => {
      p.visible = this.burst > 0;
      if (p.visible) {
        p.position.x += Math.cos(i * 17) * dt * 7;
        p.position.y += (Math.sin(i * 17) * 7 + 12 * this.burst - 11) * dt;
        p.position.z += dt * (i % 6);
        p.rotation.x += dt * 8;
        p.rotation.z += dt * i;
      }
    });
    const label =
      this.phase === "done"
        ? L("Mål", "Finish") + "  " + this.kills + "/10"
        : this.phase === "run"
          ? this.message +
            "   •   400 km/h   •   " +
            Math.ceil(this.time) +
            " s"
          : this.index +
            1 +
            "/10   " +
            robots[this.index][0] +
            "   " +
            "◆".repeat(this.hp) +
            "   •   " +
            (3 - this.shots) +
            L(" bollar", " balls") +
            "   •   " +
            Math.max(0, Math.ceil(this.time)) +
            " s   " +
            this.message;
    const text = label + "   |   " + this.points + " p";
    if (this.hud.textContent !== text) this.hud.textContent = text;
  }
  resize(w: number, h: number) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (this.bay) {
      const ratio = this.camera.aspect / (16 / 9);
      this.bay.repeat.set(Math.min(1, ratio), Math.min(1, 1 / ratio));
      this.bay.offset.set((1 - this.bay.repeat.x) / 2, (1 - this.bay.repeat.y) / 2);
    }
  }
  render(r: T.WebGLRenderer) {
    r.render(this.scene, this.camera);
  }
  dispose() {
    this.bay?.dispose();
    this.hud.remove();
    disposeObject3D(this.scene);
  }
}
