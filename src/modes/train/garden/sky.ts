// Trädgårdsförsvar 3D: the garden's light, sky, weather and fireworks. The looks glide from one to the
// next while the game is being played; the sparks of every rocket share one buffer.
import * as THREE from "three";
import { makeCanvasTexture } from "../../../render/sky";
import type { GardenLook, WeatherKind } from "./levels";

export type SkyParts = {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  street: THREE.Mesh;
  /** The leaf materials of the garden's own trees. */
  leaves: THREE.MeshStandardMaterial[];
};

/** The picture-light of the garden's preset (aaaVisuals "stadium-day") on a sunny day. */
const DAY_ENV = 0.95;

const col = (hex: number) => new THREE.Color(hex);

type Blend = {
  sun: THREE.Color; sunPower: number; sky: THREE.Color; ground: THREE.Color; skyPower: number; ambient: number; street: THREE.Color;
  veilTop: THREE.Color; veilLow: THREE.Color; veil: number; stars: number; cover: THREE.Color; coverAmount: number; leaves: THREE.Color; turned: number;
};

function blendOf(l: GardenLook): Blend {
  return {
    sun: col(l.sun), sunPower: l.sunPower, sky: col(l.sky), ground: col(l.ground), skyPower: l.skyPower, ambient: l.ambient, street: col(l.street),
    veilTop: col(l.veilTop), veilLow: col(l.veilLow), veil: l.veil, stars: l.stars, cover: col(l.cover), coverAmount: l.coverAmount,
    leaves: col(l.leaves[0]), turned: l.leaves[1],
  };
}

export class GardenSky {
  private readonly parts: SkyParts;
  private readonly now: Blend;
  private to: Blend;
  private readonly leaf = { uLeaf: { value: new THREE.Color() }, uTurned: { value: 0 } };
  private readonly veilMat: THREE.ShaderMaterial;
  private readonly veil: THREE.Mesh;
  private readonly covers: THREE.MeshStandardMaterial[] = [];
  private readonly weather = new Weather();
  private flash = 0;
  private readonly flashColor = new THREE.Color();
  private clock = 0;

  constructor(parts: SkyParts, look: GardenLook) {
    this.parts = parts;
    this.now = blendOf(look);
    this.to = blendOf(look);
    for (const m of parts.leaves) {
      // the leaves turn: the season's colour takes over from the green, light and shade in the crown stay
      const shade = Math.min(1.25, 0.45 + (m.color.r + m.color.g + m.color.b) * 0.55).toFixed(3);
      m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, this.leaf);
        shader.fragmentShader = "uniform vec3 uLeaf; uniform float uTurned;\n" + shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float grain = 1.0;
          #ifdef USE_MAP
            grain = clamp(dot(sampledDiffuseColor.rgb, vec3(2.7)), 0.55, 1.35);
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, uLeaf * grain * ${shade}, uTurned);`,
        );
      };
      m.customProgramCacheKey = () => "garden-leaf-" + shade;
    }

    this.veilMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color() },
        uLow: { value: new THREE.Color() },
        uVeil: { value: 0 },
        uStars: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uTop, uLow; uniform float uVeil, uStars, uTime;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vDir);
          float up = d.y;
          vec3 c = mix(uLow, uTop, smoothstep(0.02, 0.42, up));
          // (the houses and the trees of the painted street stay in sight: the veil thickens above them)
          float a = uVeil * smoothstep(0.03, 0.26, up);
          a = mix(a, 1.0, smoothstep(0.26, 0.4, up) * smoothstep(0.6, 0.9, uVeil));
          vec2 cell = vec2(atan(d.x, -d.z) * 46.0, up * 60.0);
          vec2 id = floor(cell);
          vec2 at = fract(cell) - 0.5 - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7;
          float seed = hash(id);
          float star = step(0.72, seed) * smoothstep(0.13 * seed, 0.0, length(at)) * (0.65 + 0.35 * sin(uTime * (1.0 + seed * 3.0) + seed * 40.0));
          c += vec3(0.95, 0.97, 1.0) * star * uStars * smoothstep(0.08, 0.2, up);
          gl_FragColor = vec4(c, max(a, star * uStars * a));
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.veil = new THREE.Mesh(new THREE.SphereGeometry(165, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.52), this.veilMat);
    this.veil.position.set(0, 0, -44);
    this.veil.renderOrder = -4;
    this.veil.frustumCulled = false;
    parts.scene.add(this.veil, this.weather.points);

    // What lies on the grass (snow, leaves, petals): one patchy layer over the lawn, one over the ground beyond the fence
    for (const [w, h, y, z, rx, ry] of [[29, 86, 0.008, -39, 3, 9], [340, 340, -0.03, -60, 34, 34]]) {
      const tex = makeCanvasTexture(256, (ctx, size) => {
        ctx.clearRect(0, 0, size, size);
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.fillRect(0, 0, size, size);
        for (let i = 0; i < 420; i++) {
          const r = 3 + ((i * 7919) % 100) / 7;
          const x = ((i * 104729) % 1000) / 1000 * size;
          const v = ((i * 15485863) % 1000) / 1000 * size;
          ctx.fillStyle = i % 3 ? "rgba(255,255,255,0.34)" : "rgba(255,255,255,0.7)";
          for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
            ctx.beginPath();
            ctx.ellipse(x + ox, v + oy, r, r * 0.62, i, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });
      tex.repeat.set(rx, ry);
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0, roughness: 0.9, depthWrite: false });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, y, z);
      mesh.receiveShadow = true;
      mesh.renderOrder = -1;
      parts.scene.add(mesh);
      this.covers.push(mat);
    }
    this.weather.set(look.weather, true);
    this.apply();
  }

  /** Glide over to another look; `now`: at once (a game that has just been opened). */
  setLook(look: GardenLook, now = false): void {
    this.to = blendOf(look);
    if (now) this.mix(1);
    this.weather.set(look.weather, now);
    this.apply();
  }

  /** The light of a rocket bursting. */
  glow(color: number, power: number): void {
    this.flashColor.set(color);
    this.flash = Math.min(1.6, this.flash + power);
  }

  private mix(k: number): void {
    const a = this.now;
    const b = this.to;
    for (const key of ["sun", "sky", "ground", "street", "veilTop", "veilLow", "cover", "leaves"] as const) a[key].lerp(b[key], k);
    for (const key of ["sunPower", "skyPower", "ambient", "veil", "stars", "coverAmount", "turned"] as const) a[key] += (b[key] - a[key]) * k;
  }

  private apply(): void {
    const { sun, hemi, street, scene } = this.parts;
    const n = this.now;
    sun.color.copy(n.sun);
    sun.intensity = n.sunPower;
    hemi.color.copy(n.sky).lerp(this.flashColor, Math.min(0.7, this.flash));
    hemi.groundColor.copy(n.ground);
    hemi.intensity = n.skyPower + this.flash * 1.1;
    (street.material as THREE.MeshBasicMaterial).color.copy(n.street);
    this.leaf.uLeaf.value.copy(n.leaves);
    this.leaf.uTurned.value = n.turned;
    (scene.fog as THREE.Fog | null)?.color.copy(n.veilLow).lerp(col(0x9bdcff), 1 - n.veil);
    const u = this.veilMat.uniforms;
    (u.uTop.value as THREE.Color).copy(n.veilTop);
    (u.uLow.value as THREE.Color).copy(n.veilLow);
    u.uVeil.value = n.veil;
    u.uStars.value = n.stars;
    this.veil.visible = n.veil > 0.005;
    for (const m of this.covers) {
      m.color.copy(n.cover);
      m.opacity = n.coverAmount;
      m.visible = n.coverAmount > 0.005;
    }
  }

  update(dt: number): void {
    this.clock += dt;
    this.flash *= Math.exp(-5 * dt);
    if (this.flash < 0.002) this.flash = 0;
    this.veilMat.uniforms.uTime.value = this.clock;
    this.mix(1 - Math.exp(-0.85 * dt));
    this.apply();
    this.weather.update(dt);
  }

  /** (set just before the picture is drawn: the scene's preset puts its own value back when its files arrive) */
  beforeRender(): void {
    this.parts.scene.environmentIntensity = DAY_ENV * this.now.ambient;
  }

  dispose(): void {
    this.weather.dispose();
  }
}

// ---------------------------------------------------------------------------------------------- points

const POINT_VERT = `
  attribute vec4 aColor; attribute float aSize;
  varying vec4 vColor; varying float vSpin;
  uniform float uScale; uniform float uTime;
  void main(){
    vColor = aColor;
    vSpin = position.x * 3.0 + position.y * 1.7 + uTime * 1.5;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 1.0, uScale * 0.09);
    gl_Position = projectionMatrix * mv;
  }`;
/** uShape 0: a soft glowing dot, 1: a turning leaf, 2: a rain streak, 3: a flake with an edge. uGlow 1 adds light, 0 covers what is behind. */
const POINT_FRAG = `
  varying vec4 vColor; varying float vSpin;
  uniform float uShape; uniform float uGlow; uniform float uFade;
  void main(){
    vec2 p = gl_PointCoord - 0.5;
    float a;
    if (uShape < 0.5) { float r = length(p) * 2.0; a = pow(max(0.0, 1.0 - r), 1.6) + smoothstep(0.42, 0.2, r) * 0.8; }
    else if (uShape < 1.5) { float s = sin(vSpin), c = cos(vSpin); p = mat2(c, -s, s, c) * p; p.y *= 1.0 + 1.6 * abs(sin(vSpin * 0.7)); a = smoothstep(0.42, 0.34, abs(p.x) + abs(p.y) * 1.5); }
    else if (uShape < 2.5) { a = smoothstep(0.045, 0.0, abs(p.x)) * smoothstep(0.5, 0.2, abs(p.y)); }
    else { a = smoothstep(0.5, 0.3, length(p)); }
    a = min(1.0, a) * vColor.a * uFade;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor.rgb, 1.0);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - uGlow));
  }`;

function pointMaterial(shape: number, glow: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1000 }, uTime: { value: 0 }, uShape: { value: shape }, uGlow: { value: glow }, uFade: { value: 1 } },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    fog: false,
  });
}

class PointCloud {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly pos: Float32Array;
  readonly color: Float32Array;
  readonly size: Float32Array;

  constructor(count: number, shape: number, glow: number) {
    this.pos = new Float32Array(count * 3);
    this.color = new Float32Array(count * 4);
    this.size = new Float32Array(count);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aColor", new THREE.BufferAttribute(this.color, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, pointMaterial(shape, glow));
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    // (sizes are in metres: how many pixels a metre is one metre away depends on the picture's height)
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
      this.points.material.uniforms.uScale.value = h * 0.5 * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5];
    };
  }

  send(): void {
    for (const key of ["position", "aColor", "aSize"]) (this.points.geometry.attributes[key] as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

type WeatherSpec = { count: number; shape: number; glow: number; size: number; fall: number; drift: number; sway: number; colors: number[]; twinkle?: boolean };
const WEATHER: Record<WeatherKind, WeatherSpec> = {
  none: { count: 0, shape: 0, glow: 1, size: 0.1, fall: 0, drift: 0, sway: 0, colors: [0xffffff] },
  glitter: { count: 90, shape: 0, glow: 0.9, size: 0.2, fall: -0.25, drift: 0.3, sway: 0.5, colors: [0xffd27a, 0xffb347, 0xfff0b8], twinkle: true },
  leaves: { count: 240, shape: 1, glow: 0, size: 0.6, fall: 1.5, drift: 1.1, sway: 1.3, colors: [0xd8571a, 0xf0a020, 0xa8331a, 0xe8c040] },
  fireflies: { count: 110, shape: 0, glow: 1, size: 0.3, fall: 0, drift: 0.2, sway: 1.1, colors: [0xb8ff5a, 0xe8ff8a], twinkle: true },
  snow: { count: 420, shape: 3, glow: 0, size: 0.17, fall: 1.9, drift: 0.5, sway: 0.7, colors: [0xffffff] },
  petals: { count: 300, shape: 1, glow: 0, size: 0.4, fall: 1.0, drift: 0.9, sway: 1.2, colors: [0xffb3d1, 0xff8cba, 0xffe3ee] },
  rain: { count: 420, shape: 2, glow: 0.35, size: 0.95, fall: 19, drift: 0.6, sway: 0, colors: [0xd2e8fa] },
  stardust: { count: 150, shape: 0, glow: 1, size: 0.17, fall: 0.35, drift: 0.5, sway: 0.5, colors: [0x9fe8ff, 0xffffff, 0xb9a6ff], twinkle: true },
  embers: { count: 190, shape: 0, glow: 1, size: 0.2, fall: -1.6, drift: 0.5, sway: 0.7, colors: [0xff7a2a, 0xffc24a, 0xff4420], twinkle: true },
  confetti: { count: 260, shape: 1, glow: 0, size: 0.36, fall: 1.4, drift: 0.4, sway: 0.9, colors: [0xffd23f, 0xff4f9a, 0x38d0ff, 0x52e07a, 0xffffff] },
};
const WEATHER_MAX = 420;
/** The box the weather fills: x -17..17, y 0..15, z 3..-52. */
const BOX = { w: 34, h: 15, d: 55 };

class Weather {
  private readonly cloud = new PointCloud(WEATHER_MAX, 0, 0);
  readonly points = this.cloud.points;
  private kind: WeatherKind = "none";
  private next: WeatherKind | null = null;
  private fade = 0;
  private clock = 0;
  private readonly seed = Float32Array.from({ length: WEATHER_MAX }, () => Math.random());

  set(kind: WeatherKind, now: boolean): void {
    if (now) {
      this.begin(kind);
      this.fade = 1;
    } else this.next = kind === this.kind ? null : kind;
  }

  private begin(kind: WeatherKind): void {
    this.kind = kind;
    this.next = null;
    this.fade = 0;
    const spec = WEATHER[kind];
    const { pos, color, size } = this.cloud;
    const c = new THREE.Color();
    for (let i = 0; i < WEATHER_MAX; i++) {
      pos[i * 3] = (Math.random() - 0.5) * BOX.w;
      pos[i * 3 + 1] = Math.random() * (kind === "fireflies" ? 4 : BOX.h);
      pos[i * 3 + 2] = 3 - Math.random() * BOX.d;
      c.set(spec.colors[i % spec.colors.length]);
      color.set([c.r, c.g, c.b, i < spec.count ? 1 : 0], i * 4);
      size[i] = spec.size * (0.7 + this.seed[i] * 0.6);
    }
    const u = this.points.material.uniforms;
    u.uShape.value = spec.shape;
    u.uGlow.value = spec.glow;
    this.points.geometry.setDrawRange(0, spec.count);
    this.points.visible = spec.count > 0;
    this.cloud.send();
  }

  update(dt: number): void {
    this.clock += dt;
    if (this.next !== null) {
      this.fade -= dt * 0.9;
      if (this.fade <= 0 || this.kind === "none") this.begin(this.next);
    } else this.fade = Math.min(1, this.fade + dt * 0.5);
    const spec = WEATHER[this.kind];
    if (!spec.count) return;
    const { pos, color } = this.cloud;
    const low = this.kind === "fireflies";
    for (let i = 0; i < spec.count; i++) {
      const s = this.seed[i];
      const p = i * 3;
      const w = this.clock * (0.7 + s) + s * 60;
      pos[p] += (spec.drift * (0.6 + s * 0.8) + Math.sin(w) * spec.sway) * dt;
      pos[p + 1] += (low ? Math.cos(w * 0.8) * 0.5 : -spec.fall * (0.7 + s * 0.6)) * dt;
      if (pos[p] > BOX.w / 2) pos[p] -= BOX.w;
      if (pos[p + 1] < 0) pos[p + 1] += low ? 1 : BOX.h;
      else if (pos[p + 1] > BOX.h) pos[p + 1] -= BOX.h;
      if (spec.twinkle) color[i * 4 + 3] = 0.35 + 0.65 * Math.abs(Math.sin(w * 1.6));
    }
    this.points.material.uniforms.uFade.value = Math.max(0, this.fade);
    this.points.material.uniforms.uTime.value = this.clock;
    this.cloud.send();
  }

  dispose(): void {
    this.cloud.dispose();
  }
}

// ---------------------------------------------------------------------------------------------- fireworks

export type BurstShape = "ball" | "ring" | "willow" | "heart" | "star" | "99";
const SPARKS = 9000;
const FIRE_COLORS = [0xff3b5c, 0xffd23f, 0x4ade5a, 0x38c8ff, 0xb46bff, 0xff8a2b, 0xff6ad5, 0xffffff];

type Rocket = { x: number; y: number; z: number; vx: number; vy: number; fuse: number; color: number; shape: BurstShape; size: number };

/** A flat figure as directions from its middle: what a rocket that draws something throws its sparks along. */
function figure(shape: BurstShape, n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const a = t * Math.PI * 2;
    if (shape === "heart") {
      out.push([0.062 * 16 * Math.sin(a) ** 3, 0.062 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]);
    } else if (shape === "star") {
      const k = t * 10;
      const at = (m: number) => {
        const r = m % 2 ? 0.42 : 1;
        const b = (m / 10) * Math.PI * 2 + Math.PI / 2;
        return [Math.cos(b) * r, Math.sin(b) * r];
      };
      const [p, q] = [at(Math.floor(k)), at(Math.floor(k) + 1)];
      const f = k % 1;
      out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
    } else if (shape === "99") {
      const right = i % 2;
      const u = (i >> 1) / (n / 2);
      const cx = right ? 0.62 : -0.62;
      // the bowl of the nine, then its tail
      if (u < 0.62) {
        const b = (u / 0.62) * Math.PI * 2;
        out.push([cx + Math.cos(b) * 0.44, 0.4 + Math.sin(b) * 0.44]);
      } else {
        const v = (u - 0.62) / 0.38;
        out.push([cx + 0.44 - v * v * 0.5, 0.4 - v * 1.25]);
      }
    } else out.push([Math.cos(a), Math.sin(a)]);
  }
  return out;
}

export class Fireworks {
  private readonly cloud = new PointCloud(SPARKS, 0, 0.35);
  readonly points = this.cloud.points;
  private readonly vel = new Float32Array(SPARKS * 3);
  private readonly life = new Float32Array(SPARKS);
  private readonly span = new Float32Array(SPARKS).fill(1);
  private readonly pull = new Float32Array(SPARKS);
  private readonly base = new Float32Array(SPARKS);
  private readonly rockets: Rocket[] = [];
  private cursor = 0;
  private alive = 0;
  /** A rocket goes up, a rocket bursts: the game puts the sound and the light to it. */
  onLaunch: () => void = () => {};
  onBurst: (color: number, size: number) => void = () => {};

  constructor() {
    this.points.visible = false;
  }

  /** At night the sparks add light; against a bright sky they have to cover it to be seen. */
  setNight(night: boolean): void {
    this.points.material.uniforms.uGlow.value = night ? 0.92 : 0.1;
  }

  rocket(x: number, z: number, height: number, shape?: BurstShape, color?: number, size = 1): void {
    const flight = 0.95 + Math.random() * 0.35;
    this.rockets.push({
      x, y: 0.5, z,
      vx: (Math.random() - 0.5) * 3,
      vy: height / flight,
      fuse: flight,
      color: color ?? FIRE_COLORS[Math.floor(Math.random() * FIRE_COLORS.length)],
      shape: shape ?? (["ball", "ball", "ball", "willow", "willow", "ring", "star", "heart"] as const)[Math.floor(Math.random() * 8)],
      size,
    });
    this.onLaunch();
  }

  private spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: THREE.Color, size: number, life: number, pull: number): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % SPARKS;
    this.cloud.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.cloud.color.set([c.r, c.g, c.b, 1], i * 4);
    this.base[i] = size;
    this.life[i] = life;
    this.span[i] = life;
    this.pull[i] = pull;
    this.alive = Math.max(this.alive, life);
  }

  burst(x: number, y: number, z: number, shape: BurstShape, color: number, size = 1): void {
    const main = new THREE.Color(color);
    const pale = main.clone().lerp(new THREE.Color(0xffffff), 0.65);
    const other = new THREE.Color(FIRE_COLORS[Math.floor(Math.random() * FIRE_COLORS.length)]);
    if (shape === "ball" || shape === "willow") {
      const n = shape === "ball" ? 300 : 210;
      const gold = new THREE.Color(0xffc861);
      for (let i = 0; i < n; i++) {
        // evenly over a ball
        const up = 1 - (2 * (i + 0.5)) / n;
        const r = Math.sqrt(1 - up * up);
        const a = i * 2.399963;
        const inner = shape === "ball" && i % 3 === 0;
        const v = (shape === "ball" ? (inner ? 9 : 19) : 13) * size * (0.92 + Math.random() * 0.16);
        const c = shape === "willow" ? gold : inner ? other : i % 5 === 0 ? pale : main;
        this.spark(x, y, z, Math.cos(a) * r * v, up * v, Math.sin(a) * r * v, c, 1.25 * size, shape === "ball" ? 1.5 + Math.random() * 0.5 : 2.6 + Math.random() * 0.8, shape === "ball" ? 3.2 : 4.6);
      }
    } else {
      const n = shape === "99" ? 320 : 170;
      const v = (shape === "99" ? 20 : 14) * size;
      const tilt = shape === "ring" ? 0.9 : 0;
      figure(shape, n).forEach(([px, py], i) => {
        this.spark(x, y, z, px * v, py * v * Math.cos(tilt), py * v * Math.sin(tilt), i % 6 === 0 ? pale : main, 1.35 * size, shape === "99" ? 3 : 1.9, shape === "99" ? 0.7 : 1.8);
      });
      if (shape !== "99") for (let i = 0; i < 40; i++) {
        const a = Math.random() * Math.PI * 2;
        const b = Math.random() * 5 * size;
        this.spark(x, y, z, Math.cos(a) * b, Math.sin(a) * b, (Math.random() - 0.5) * b, other, 0.6 * size, 1.1, 3);
      }
    }
    this.onBurst(color, size);
  }

  /** A spark of a trail (a rocket's, or the restart ball's). */
  trail(x: number, y: number, z: number, color: number, size = 0.5): void {
    this.spark(x, y, z, (Math.random() - 0.5) * 1.6, -2 - Math.random() * 2, (Math.random() - 0.5) * 1.6, new THREE.Color(color), size, 0.35 + Math.random() * 0.35, 2);
  }

  update(dt: number): void {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.fuse -= dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      this.trail(r.x, r.y, r.z, 0xffd9a0, 0.6);
      this.trail(r.x, r.y - r.vy * dt * 0.5, r.z, 0xffb060, 0.45);
      if (r.fuse <= 0) {
        this.rockets.splice(i, 1);
        this.burst(r.x, r.y, r.z, r.shape, r.color, r.size);
      }
    }
    this.points.visible = this.alive > 0;
    if (this.alive <= 0) return;
    this.alive -= dt;
    const { pos, color, size } = this.cloud;
    const drag = Math.exp(-1.35 * dt);
    for (let i = 0; i < SPARKS; i++) {
      if (this.life[i] <= 0) {
        if (size[i] !== 0) {
          size[i] = 0;
          color[i * 4 + 3] = 0;
        }
        continue;
      }
      this.life[i] -= dt;
      const p = i * 3;
      const v = this.vel;
      v[p] *= drag;
      v[p + 1] = v[p + 1] * drag - this.pull[i] * dt;
      v[p + 2] *= drag;
      pos[p] += v[p] * dt;
      pos[p + 1] += v[p + 1] * dt;
      pos[p + 2] += v[p + 2] * dt;
      const k = Math.max(0, this.life[i] / this.span[i]);
      size[i] = this.base[i] * (0.45 + 0.55 * k);
      color[i * 4 + 3] = Math.min(1, k * 2.2) * (k < 0.4 ? 0.65 + 0.35 * Math.sin(i * 7 + this.life[i] * 40) : 1);
    }
    this.points.material.uniforms.uTime.value += dt;
    this.cloud.send();
  }

  clear(): void {
    this.rockets.length = 0;
    this.life.fill(0);
    this.cloud.size.fill(0);
    this.cloud.send();
    this.alive = 0;
    this.points.visible = false;
  }

  dispose(): void {
    this.cloud.dispose();
  }
}
