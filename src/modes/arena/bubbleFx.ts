// Bubble Shooter's glass: the shards a bursting bubble breaks into (they fly, spin, glitter and
// clatter on the pier), and the figures etched in light on the board's pane (balls left, score).
import * as THREE from "three";

const SHARD_VERT = /* glsl */ `
attribute vec3 aColor;
varying vec3 vN;
varying vec3 vV;
varying vec3 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

// A splinter of coloured glass: dark seen through, bright where a face catches the moon or a lantern.
const SHARD_FRAG = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vColor;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  if (dot(n, v) < 0.0) n = -n;
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  vec3 pale = mix(vColor, vec3(1.0), 0.55);
  vec3 col = vColor * (0.22 + 0.55 * ndv);
  col += pale * pow(1.0 - ndv, 2.0) * 0.9;
  float moon = pow(max(dot(reflect(-normalize(vec3(-0.50, 0.78, 0.62)), n), v), 0.0), 26.0);
  float lampL = pow(max(dot(reflect(-normalize(vec3(-0.75, 0.10, 0.65)), n), v), 0.0), 18.0);
  float lampR = pow(max(dot(reflect(-normalize(vec3(0.75, 0.10, 0.65)), n), v), 0.0), 18.0);
  col += vec3(1.0) * moon * 3.2 + vec3(1.0, 0.72, 0.42) * (lampL + lampR) * 2.2;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Splinters of glass: one instanced mesh, simple flight with a floor to bounce and come to rest on. */
export class Shards {
  readonly mesh: THREE.InstancedMesh;
  private n: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private axis: Float32Array;
  private angle: Float32Array;
  private spin: Float32Array;
  private size: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private colour: Float32Array;
  private cursor = 0;
  private alive = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private a = new THREE.Vector3();
  /** Called when a splinter first strikes the floor hard (for a sound now and then). */
  onClatter: ((speed: number) => void) | null = null;

  constructor(n: number) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.axis = new Float32Array(n * 3);
    this.angle = new Float32Array(n);
    this.spin = new Float32Array(n);
    this.size = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.colour = new Float32Array(n * 3);
    const geo = new THREE.TetrahedronGeometry(1, 0);
    geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(this.colour, 3));
    const mat = new THREE.ShaderMaterial({ vertexShader: SHARD_VERT, fragmentShader: SHARD_FRAG, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.count = n;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, this.m);
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, colour: THREE.Color, size: number, life: number): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.n;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.a.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    this.axis[i * 3] = this.a.x;
    this.axis[i * 3 + 1] = this.a.y;
    this.axis[i * 3 + 2] = this.a.z;
    this.angle[i] = Math.random() * 6.28;
    this.spin[i] = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 16);
    // long thin splinters and small chips
    this.size[i * 3] = size * (0.5 + Math.random() * 0.9);
    this.size[i * 3 + 1] = size * (0.12 + Math.random() * 0.22);
    this.size[i * 3 + 2] = size * (0.35 + Math.random() * 0.7);
    this.life[i] = life;
    this.max[i] = life;
    this.colour[i * 3] = colour.r;
    this.colour[i * 3 + 1] = colour.g;
    this.colour[i * 3 + 2] = colour.b;
    (this.mesh.geometry.attributes.aColor as THREE.InstancedBufferAttribute).needsUpdate = true;
    this.alive = this.n; // (some are in the air again: every slot is looked at until all lie still)
  }

  /** `floorY`: the pier; `backZ`: the board's pane, which nothing passes through; `halfW`: the side walls. */
  update(dt: number, floorY: number, backZ: number, halfW: number): void {
    if (this.alive === 0) return;
    let live = 0;
    const g = 27;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m);
        continue;
      }
      live++;
      const p = i * 3;
      this.vel[p + 1] -= g * dt;
      this.pos[p] += this.vel[p] * dt;
      this.pos[p + 1] += this.vel[p + 1] * dt;
      this.pos[p + 2] += this.vel[p + 2] * dt;
      this.angle[i] += this.spin[i] * dt;
      if (this.pos[p + 2] < backZ) {
        this.pos[p + 2] = backZ;
        this.vel[p + 2] = Math.abs(this.vel[p + 2]) * 0.4;
      }
      // (inside the frame the walls hold them; once in front of it they may go where they like)
      if (this.pos[p + 2] < 1.1 && Math.abs(this.pos[p]) > halfW) {
        this.pos[p] = Math.sign(this.pos[p]) * halfW;
        this.vel[p] = -this.vel[p] * 0.45;
      }
      if (this.pos[p + 1] < floorY && this.pos[p + 2] < 13 && Math.abs(this.pos[p]) < 10.4) {
        this.pos[p + 1] = floorY;
        const hit = -this.vel[p + 1];
        if (hit > 5 && this.onClatter) this.onClatter(hit);
        if (hit > 1.6) {
          this.vel[p + 1] = hit * 0.36;
          this.vel[p] *= 0.72;
          this.vel[p + 2] *= 0.72;
          this.spin[i] *= 0.6;
        } else {
          // it lies still, flat on the boards
          this.vel[p] *= Math.max(0, 1 - dt * 6);
          this.vel[p + 1] = 0;
          this.vel[p + 2] *= Math.max(0, 1 - dt * 6);
          this.spin[i] *= Math.max(0, 1 - dt * 8);
        }
      }
      const f = Math.min(1, this.life[i] / 0.35);
      this.a.set(this.axis[p], this.axis[p + 1], this.axis[p + 2]);
      this.q.setFromAxisAngle(this.a, this.angle[i]);
      this.v.set(this.pos[p], this.pos[p + 1], this.pos[p + 2]);
      this.s.set(this.size[p] * f, this.size[p + 1] * f, this.size[p + 2] * f);
      this.m.compose(this.v, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.alive = live;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const HUD_FONT = '"Arial Rounded MT Bold", "Avenir Next", "Nunito", "Segoe UI", system-ui, sans-serif';

export type GlassPanelContent = {
  label: string;
  value: string;
  /** Red and urgent (the last balls). */
  warn?: boolean;
  /** The multiplier, drawn as a medal in the corner ("×3"); left out on a panel without one. */
  mult?: number;
  /** Lit pips of three under the medal: how near the comet is. */
  pips?: number;
  /** The comet is in the launcher: the pips blaze. */
  armed?: boolean;
};

/**
 * A panel of figures etched in light on the board's glass: a label and a number, drawn on a canvas
 * and shown on a plane in the scene (so what falls in front of the pane falls in front of them).
 */
export class GlassPanel {
  readonly mesh: THREE.Mesh;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private texture: THREE.CanvasTexture;
  private w: number;
  private h: number;
  private key = "";
  private bump = 0;

  /** `width`, `height` in bubbles; drawn at `px` canvas pixels a bubble. */
  constructor(width: number, height: number, px = 150) {
    this.w = Math.round(width * px);
    this.h = Math.round(height * px);
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.ctx = this.canvas.getContext("2d");
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, toneMapped: false });
    mat.color.setScalar(1.0);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    this.mesh.renderOrder = -3;
  }

  set(content: GlassPanelContent): void {
    const key = JSON.stringify(content);
    if (key === this.key) return;
    const changedValue = this.key !== "" && JSON.parse(this.key).value !== content.value;
    this.key = key;
    if (changedValue) this.bump = 1;
    this.draw(content);
  }

  /** The panel swells for a moment when its number changes. */
  update(dt: number): void {
    if (this.bump <= 0) return;
    this.bump = Math.max(0, this.bump - dt * 3.6);
    const k = this.bump * this.bump;
    this.mesh.scale.setScalar(1 + 0.1 * k);
  }

  private draw(content: GlassPanelContent): void {
    const c = this.ctx;
    if (!c) return;
    const { w, h } = this;
    const u = h / 1.9; // one bubble in canvas pixels (the panels are 1.9 bubbles tall)
    c.clearRect(0, 0, w, h);
    // the pane's plate: a breath of mist on the glass, a thin line of light around it
    const r = u * 0.4;
    const pad = u * 0.08;
    c.beginPath();
    c.roundRect(pad, pad, w - pad * 2, h - pad * 2, r);
    const fill = c.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, "rgba(60, 130, 220, 0.30)");
    fill.addColorStop(0.5, "rgba(14, 40, 110, 0.42)");
    fill.addColorStop(1, "rgba(4, 14, 50, 0.6)");
    c.fillStyle = fill;
    c.fill();
    c.lineWidth = u * 0.035;
    c.strokeStyle = content.warn ? "rgba(255, 120, 100, 0.95)" : "rgba(150, 232, 255, 0.9)";
    c.shadowColor = content.warn ? "rgba(255, 80, 60, 0.9)" : "rgba(90, 210, 255, 0.9)";
    c.shadowBlur = u * 0.12;
    c.stroke();
    c.shadowBlur = 0;

    const x0 = u * 0.36;
    c.textBaseline = "alphabetic";
    c.textAlign = "left";
    // label
    c.font = `800 ${Math.round(u * 0.27)}px ${HUD_FONT}`;
    c.fillStyle = content.warn ? "#ffc2b6" : "#bfeeff";
    c.shadowColor = "rgba(0, 20, 60, 0.9)";
    c.shadowBlur = u * 0.03;
    let lx = x0;
    for (const ch of content.label) {
      c.fillText(ch, lx, u * 0.6);
      lx += c.measureText(ch).width + u * 0.045;
    }
    // number: as wide as there is room for
    let size = u * 1.0;
    const room = w - x0 * 2;
    c.font = `900 ${Math.round(size)}px ${HUD_FONT}`;
    const measured = c.measureText(content.value).width;
    if (measured > room) size *= room / measured;
    c.font = `900 ${Math.round(size)}px ${HUD_FONT}`;
    const base = u * 1.55;
    const grad = c.createLinearGradient(0, base - size * 0.8, 0, base);
    if (content.warn) {
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.55, "#ffb3a4");
      grad.addColorStop(1, "#ff4a36");
    } else {
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.5, "#e4fbff");
      grad.addColorStop(1, "#6fe0ff");
    }
    // (a soft glow behind, then the figures themselves sharp on top, with a dark edge to stand off the glow)
    c.shadowColor = content.warn ? "rgba(255, 70, 50, 0.85)" : "rgba(70, 205, 255, 0.8)";
    c.shadowBlur = u * 0.22;
    c.fillStyle = content.warn ? "rgba(255, 90, 70, 0.55)" : "rgba(90, 210, 255, 0.5)";
    c.fillText(content.value, x0, base);
    c.shadowBlur = 0;
    c.lineJoin = "round";
    c.lineWidth = size * 0.07;
    c.strokeStyle = "rgba(4, 16, 50, 0.9)";
    c.strokeText(content.value, x0, base);
    c.fillStyle = grad;
    c.fillText(content.value, x0, base);

    if (content.mult !== undefined) {
      // the multiplier: a medal in the corner, gold once it counts, rose at four and five
      const mx = w - u * 0.72;
      const my = u * 0.62;
      const mr = u * 0.36;
      const on = content.mult > 1;
      c.beginPath();
      c.arc(mx, my, mr, 0, Math.PI * 2);
      if (on) {
        const g = c.createRadialGradient(mx - mr * 0.3, my - mr * 0.35, mr * 0.1, mx, my, mr);
        if (content.mult >= 4) {
          g.addColorStop(0, "#ffe9f6");
          g.addColorStop(0.55, "#ff5fb4");
          g.addColorStop(1, "#c92cff");
        } else {
          g.addColorStop(0, "#fff6c8");
          g.addColorStop(0.55, "#ffc530");
          g.addColorStop(1, "#ff8a1a");
        }
        c.shadowColor = content.mult >= 4 ? "rgba(255, 90, 200, 0.95)" : "rgba(255, 180, 40, 0.95)";
        c.shadowBlur = u * 0.3;
        c.fillStyle = g;
        c.fill();
        c.shadowBlur = 0;
      } else {
        c.fillStyle = "rgba(255, 255, 255, 0.07)";
        c.fill();
        c.lineWidth = u * 0.025;
        c.strokeStyle = "rgba(255, 255, 255, 0.25)";
        c.stroke();
      }
      c.font = `900 ${Math.round(u * 0.36)}px ${HUD_FONT}`;
      c.textAlign = "center";
      c.fillStyle = on ? (content.mult >= 4 ? "#ffffff" : "#3a1c00") : "rgba(255, 255, 255, 0.5)";
      c.fillText("×" + content.mult, mx, my + u * 0.125);
      // three pips under it: the run of popping shots that brings the comet
      const pips = content.pips ?? 0;
      for (let i = 0; i < 3; i++) {
        const px = mx + (i - 1) * u * 0.24;
        const py = my + mr + u * 0.2;
        c.beginPath();
        c.arc(px, py, u * 0.075, 0, Math.PI * 2);
        const lit = content.armed || i < pips;
        if (lit) {
          c.shadowColor = content.armed ? "rgba(255, 220, 120, 1)" : "rgba(255, 190, 70, 0.95)";
          c.shadowBlur = u * (content.armed ? 0.3 : 0.18);
          c.fillStyle = content.armed ? "#fff3c4" : "#ffc94a";
          c.fill();
          c.shadowBlur = 0;
        } else {
          c.fillStyle = "rgba(255, 255, 255, 0.16)";
          c.fill();
        }
      }
      c.textAlign = "left";
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
