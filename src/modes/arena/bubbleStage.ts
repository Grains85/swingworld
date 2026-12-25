// Bubble Shooter's stage: a tee deck out over the pond of a golf course at night, under the northern
// lights: a floodlit green with its flag on either shore, bunkers, mown fairway, pines. On the deck the
// framed board the bubbles hang in, the strip of turf and the ramp the golf ball runs up, the lanterns,
// a golf bag and a stack of range balls. Nothing here knows the rules.
import * as THREE from "three";
import { getRusticWoodTextures, getSoftGlowTexture } from "../shared/proceduralTextures";
import { COLS, LAUNCH_D, MAX_ROWS, ROW_H } from "./bubbleBoard";

/** World y of the board's ceiling; the launcher is at y 0. */
export const TOP_Y = LAUNCH_D;
/** World z the bubbles hang at (the board's back is at 0). */
export const BUBBLE_Z = 0.55;
export const DECK_Y = -1.35;
export const LAKE_Y = -2.6;
const HALF_W = COLS / 2;

const SKY_GLSL = /* glsl */ `
uniform float uTime;
uniform float uAspect;
uniform float uHorizon;
uniform float uEnergy;
uniform vec3 uTint;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
// The night sky at a point of the screen (uv 0..1, y up): dusk gradient, northern lights, stars, moon.
vec3 skyColor(vec2 uv, float stars) {
  float h = clamp((uv.y - uHorizon) / (1.0 - uHorizon), 0.0, 1.0);
  vec3 zen = vec3(0.012, 0.020, 0.075);
  vec3 mid = vec3(0.022, 0.070, 0.170);
  vec3 hor = vec3(0.075, 0.215, 0.290);
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.42, h));
  col = mix(col, zen, smoothstep(0.34, 1.0, h));
  col += vec3(0.42, 0.14, 0.16) * exp(-h * 8.0) * 0.30;
  vec2 p = vec2(uv.x * uAspect, h);
  // three curtains of light: a sharp lower hem, fading upwards, rays running through them
  vec3 aur = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cx = p.x * 0.62 + fi * 1.9;
    float hem = 0.30 + 0.17 * fi + 0.085 * sin(cx * 1.45 + uTime * 0.09 + fi * 2.3) + 0.16 * (fbm(vec2(cx * 0.7 + uTime * 0.02, fi * 7.0)) - 0.5);
    float dy = h - hem;
    float body = smoothstep(-0.012, 0.01, dy) * exp(-max(dy, 0.0) * (5.5 - fi));
    float rays = 0.45 + 0.55 * vnoise(vec2(cx * 16.0 + uTime * 0.22, fi * 3.0 + uTime * 0.05));
    float drift = 0.55 + 0.45 * fbm(vec2(cx * 0.9 - uTime * 0.035, fi * 5.0));
    vec3 tint = mix(vec3(0.10, 1.00, 0.52), vec3(0.50, 0.26, 1.00), smoothstep(0.0, 0.34, dy));
    tint = mix(tint, vec3(0.10, 0.85, 0.95), 0.35 * fi * 0.5);
    // (the colour of what has just burst runs through the curtains)
    tint = mix(tint, uTint * 1.3, clamp(uEnergy * 0.55, 0.0, 0.6) * (0.5 + 0.5 * sin(cx * 2.3 + uTime * 0.7 + fi)));
    aur += tint * body * rays * drift * (0.62 - 0.12 * fi);
  }
  col += aur * (0.85 + uEnergy * 1.25);
  if (stars > 0.5) {
    vec2 g = p * 110.0;
    vec2 id = floor(g);
    float rnd = hash21(id);
    vec2 off = vec2(hash21(id + 3.1), hash21(id + 7.7)) - 0.5;
    float d = length(fract(g) - 0.5 - off * 0.7);
    float twinkle = 0.65 + 0.35 * sin(uTime * (1.0 + rnd * 3.0) + rnd * 40.0);
    float star = step(0.90, rnd) * smoothstep(0.11, 0.0, d) * twinkle * (0.35 + 1.4 * fract(rnd * 17.0));
    col += vec3(0.85, 0.92, 1.0) * star * smoothstep(0.02, 0.3, h) * (1.0 - 0.7 * clamp(dot(aur, vec3(0.6)), 0.0, 1.0));
  }
  // the moon, upper left
  vec2 mp = vec2(uv.x * uAspect, uv.y) - vec2(0.115 * uAspect, 0.835);
  float md = length(mp);
  float disc = smoothstep(0.036, 0.033, md);
  if (disc * stars > 0.0) {
    float craters = 0.86 + 0.14 * fbm(mp * 60.0 + 4.0);
    col = mix(col, vec3(1.25, 1.22, 1.05) * craters, disc);
  }
  col += vec3(0.50, 0.62, 0.80) * (exp(-md * 9.0) * 0.20 + exp(-md * 34.0) * 0.35);
  return col;
}
`;

const SCREEN_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export type StageUniforms = {
  uTime: { value: number };
  /** How wild the northern lights are: 0 at rest, 1 and more when the board is bursting. */
  uEnergy: { value: number };
  /** The colour that runs through them then. */
  uTint: { value: THREE.Color };
  uAspect: { value: number };
  uHorizon: { value: number };
  uRes: { value: THREE.Vector2 };
};

export type BubbleStage = {
  group: THREE.Group;
  uniforms: StageUniforms;
  /** Glow strips on the inside of the two walls (left, right): brightened when a bubble comes off them. */
  wallGlow: [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial];
  lanterns: { light: THREE.PointLight; glow: THREE.Sprite; core: THREE.MeshBasicMaterial }[];
  /** The arrows running up the lane: its texture is scrolled. */
  laneArrows: THREE.Texture | null;
  /** The colour of the bubble in play: the lane's arrows, the walls' strips and the crest's gem take it. */
  setAccent(colour: THREE.Color): void;
  /** The strings of lights take a colour for a moment (amount 0..1), then go back to their own. */
  pulse(colour: THREE.Color, amount: number): void;
  /** A burst of light in the scene (it falls on the frame, the pier, the pines) that dies in a moment. */
  flash(x: number, y: number, z: number, colour: THREE.Color, strength: number): void;
  /** The needle on the launcher's dial; turned to the aim. */
  needle: THREE.Group;
  crestGem: THREE.Mesh;
  backplate: THREE.ShaderMaterial;
  /** Where the golf ball runs, from in front of the screen up the ramp to the launcher (t 0..1). */
  /** `lift`: how far off the lane's surface (a ball's radius). */
  lanePoint(t: number, out: THREE.Vector3, lift?: number): THREE.Vector3;
  update(dt: number, time: number): void;
  dispose(): void;
};

function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget | null {
  try {
    const env = new THREE.Scene();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader:
          "varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(vec3(0.03,0.07,0.10), vec3(0.05,0.16,0.30), smoothstep(-0.2,0.5,h)); c += vec3(0.10,0.55,0.42) * smoothstep(0.25,0.75,h) * (1.0 - smoothstep(0.75,1.0,h)) * 0.45; c = mix(c, vec3(0.012,0.012,0.02), smoothstep(-0.05,-0.5,h)); gl_FragColor = vec4(c,1.0); }",
      }),
    );
    env.add(dome);
    const panel = (color: number, x: number, y: number, z: number, s: number) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(s, 12, 8), new THREE.MeshBasicMaterial({ color }));
      m.position.set(x, y, z);
      env.add(m);
    };
    panel(0xffb45a, -9, 2, 9, 2.6);
    panel(0xffb45a, 9, 2, 9, 2.6);
    panel(0xcfe0ff, -7, 12, 8, 3.2);
    panel(0xffffff, 3, 6, 14, 1.6);
    panel(0xffd9a0, 0, 1, 16, 4.5);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(env, 0.03);
    pmrem.dispose();
    env.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    return rt;
  } catch {
    return null;
  }
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function buildBubbleStage(scene: THREE.Scene, renderer: THREE.WebGLRenderer): BubbleStage {
  const group = new THREE.Group();
  scene.add(group);
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };
  const uniforms: StageUniforms = {
    uTime: { value: 0 },
    uEnergy: { value: 0 },
    uTint: { value: new THREE.Color(0.1, 1, 0.5) },
    uAspect: { value: 16 / 9 },
    uHorizon: { value: 0.4 },
    uRes: { value: new THREE.Vector2(1920, 1080) },
  };

  const envTarget = buildEnvironment(renderer);
  if (envTarget) {
    keep(envTarget);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 1.0;
  }

  // --- sky: drawn in screen space behind everything -------------------------------------------
  const sky = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(2, 2)),
    keep(
      new THREE.ShaderMaterial({
        uniforms,
        // (at the far plane, and drawn after everything solid: it is only worked out where it shows)
        depthWrite: false,
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }",
        fragmentShader:
          SKY_GLSL +
          /* glsl */ `
          varying vec2 vUv;
          void main() {
            gl_FragColor = vec4(skyColor(vUv, 1.0), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    ),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 100;
  group.add(sky);

  // --- hills: three wooded ridges, the far ones paler ------------------------------
  const ridge = (z: number, height: number, seed: number, tone: number, snow: number) => {
    const mat = keep(
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uSeed: { value: seed }, uTone: { value: tone }, uSnow: { value: snow } },
        transparent: true,
        depthWrite: false,
        vertexShader: SCREEN_VERT,
        fragmentShader:
          SKY_GLSL +
          /* glsl */ `
          uniform float uSeed; uniform float uTone; uniform float uSnow;
          varying vec2 vUv;
          float ridgeH(float x) {
            float n = fbm(vec2(x * 3.0 + uSeed, uSeed * 1.7));
            float sharp = 1.0 - abs(vnoise(vec2(x * 7.0 + uSeed * 3.0, 2.0)) * 2.0 - 1.0);
            return 0.30 + 0.40 * n + 0.07 * sharp * sharp;
          }
          void main() {
            float x = vUv.x * 9.0;
            float hgt = ridgeH(x);
            float edge = hgt - vUv.y;
            if (edge < 0.0) discard;
            float slope = ridgeH(x + 0.02) - hgt;
            vec3 rock = mix(vec3(0.014, 0.046, 0.050), vec3(0.046, 0.128, 0.150), uTone);
            // moonlit from the left: slopes facing it are lighter
            rock *= 0.8 + 0.6 * smoothstep(-0.02, 0.02, slope);
            float cap = smoothstep(0.16, 0.02, edge) * smoothstep(0.44, 0.62, hgt) * uSnow;
            cap *= 0.55 + 0.45 * vnoise(vec2(x * 40.0, vUv.y * 60.0));
            vec3 col = mix(rock, vec3(0.42, 0.56, 0.72) * (0.75 + 0.5 * smoothstep(-0.02, 0.02, slope)), cap);
            // mist rising off the lake
            col = mix(col, vec3(0.085, 0.215, 0.280), smoothstep(0.26, 0.0, vUv.y) * 0.85);
            // the lights overhead tint the tops
            col += vec3(0.02, 0.10, 0.07) * smoothstep(0.3, 0.9, vUv.y) * uTone;
            float alpha = smoothstep(0.0, 0.006, edge);
            gl_FragColor = vec4(col, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(260, height)), mat);
    mesh.position.set(seed * 3.0, LAKE_Y + height / 2 - 0.4, z);
    mesh.renderOrder = -80 + Math.round(z / 10);
    group.add(mesh);
  };
  ridge(-78, 22, 1.3, 1.0, 0.0);
  ridge(-62, 16, 4.1, 0.55, 0.0);
  ridge(-46, 12, 8.6, 0.12, 0.0);

  // --- the lake: mirrors the sky, ripples, the moon's path -----------------------------------------
  const lake = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(320, 110)),
    keep(
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: SCREEN_VERT,
        fragmentShader:
          SKY_GLSL +
          /* glsl */ `
          uniform vec2 uRes;
          varying vec3 vWorld;
          void main() {
            vec2 suv = gl_FragCoord.xy / uRes;
            float depth = clamp((uHorizon - suv.y) / max(0.001, uHorizon), 0.0, 1.0);
            float rip = vnoise(vec2(vWorld.x * 0.55 + uTime * 0.25, vWorld.z * 2.6 - uTime * 0.5)) - 0.5;
            float rip2 = vnoise(vec2(vWorld.x * 1.7 - uTime * 0.2, vWorld.z * 6.0 + uTime * 0.7)) - 0.5;
            vec2 ruv = vec2(suv.x + rip * 0.012 + rip2 * 0.004, uHorizon + (uHorizon - suv.y) * 1.25 + rip * 0.035 * (0.3 + depth));
            vec3 refl = skyColor(ruv, 0.0);
            vec3 deep = vec3(0.006, 0.022, 0.045);
            float fres = 0.42 + 0.50 * pow(1.0 - depth, 2.0);
            vec3 col = mix(deep, refl, fres);
            // the far shore's dark mirror image
            col *= 1.0 - 0.55 * smoothstep(0.10, 0.0, depth);
            // glitter
            float glint = pow(vnoise(vec2(vWorld.x * 3.0 + uTime * 0.6, vWorld.z * 9.0 - uTime * 1.3)), 14.0) * 3.0;
            float moonPath = exp(-abs(suv.x - 0.115) * 16.0);
            col += vec3(0.75, 0.85, 1.0) * glint * (0.12 + 2.2 * moonPath);
            col += vec3(0.10, 0.80, 0.55) * glint * 0.35 * smoothstep(0.0, 0.5, depth);
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    ),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(0, LAKE_Y, -24);
  lake.renderOrder = -60;
  group.add(lake);

  // --- the course on the two shores: a floodlit green on a slope, a bunker under it, fairway over the hill ---
  const greenAt = (side: number) => ({ x: side * 14.2, z: -7.3, r: 2.35 });
  const bunkerAt = (side: number) => ({ x: side * 12.6, z: -4.9, rx: 1.55, rz: 0.72 });
  /** How high the ground stands over the water at a point of a shore (below zero: under water). */
  const landH = (x: number, z: number): number => {
    const side = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const shore = 10.9 + 0.6 * Math.sin(z * 0.6 + side * 1.3) + 0.3 * Math.sin(z * 1.7 + 2.0);
    const inland = Math.min(ax - shore, -z - 3.3 + 0.3 * Math.sin(ax * 0.9));
    if (inland <= 0) return Math.max(-0.8, inland * 0.8);
    const rise = 1 - Math.exp(-inland * 0.6);
    const back = THREE.MathUtils.smoothstep(-z, 4, 17);
    let h = rise * (0.6 + 4.4 * back) + rise * 0.4 * Math.sin(ax * 0.55 + z * 0.35 + side * 0.8) + rise * 0.22 * Math.sin(ax * 1.3 - z * 0.9);
    // the green: a shelf, tipped a little toward the deck so its face shows
    const g = greenAt(side);
    const dg = Math.hypot(x - g.x, (z - g.z) * 1.15) / g.r;
    h = THREE.MathUtils.lerp(h, 1.75 + (g.z - z) * 0.3, 1 - THREE.MathUtils.smoothstep(dg, 0.9, 1.75));
    // the bunker: scooped out of the bank under it
    const b = bunkerAt(side);
    const db = Math.hypot((x - b.x) / b.rx, (z - b.z) / b.rz);
    h = Math.max(0.12, h - 0.3 * (1 - THREE.MathUtils.smoothstep(db, 0.3, 1.15)));
    return h;
  };
  const landFrag =
    SKY_GLSL +
    /* glsl */ `
    uniform vec3 uGreen; uniform vec4 uBunker; uniform float uSide; uniform float uLakeY;
    varying vec3 vWorld; varying vec3 vNrm;
    void main() {
      vec2 p = vWorld.xz;
      float h = vWorld.y - uLakeY;
      vec3 n = normalize(vNrm);
      float dg = length((p - uGreen.xy) * vec2(1.0, 1.15)) / uGreen.z;
      float green = 1.0 - smoothstep(0.93, 1.0, dg);
      float fringe = 1.0 - smoothstep(1.16, 1.28, dg);
      float bn = length((p - uBunker.xy) / uBunker.zw) + (vnoise(p * 2.3) - 0.5) * 0.22;
      float sand = 1.0 - smoothstep(0.86, 1.0, bn);
      // the fairway comes down over the hill to the green
      vec2 dir = normalize(vec2(uSide * 0.8, -1.0));
      vec2 rel = p - uGreen.xy;
      float along = dot(rel, dir);
      float across = dot(rel, vec2(-dir.y, dir.x)) + sin(along * 0.33) * 1.3;
      float fair = (1.0 - smoothstep(2.7, 3.2, abs(across))) * smoothstep(-3.4, -2.6, along);
      float stripe = step(0.5, fract(along * 0.4));
      float mott = fbm(p * 1.7);
      vec3 rough = mix(vec3(0.030, 0.095, 0.042), vec3(0.058, 0.155, 0.058), mott);
      vec3 fairC = mix(vec3(0.080, 0.240, 0.080), vec3(0.118, 0.325, 0.100), stripe);
      float check = step(0.5, fract((p.x + p.y) * 0.85));
      vec3 greenC = mix(vec3(0.115, 0.370, 0.115), vec3(0.175, 0.490, 0.150), check);
      vec3 sandC = vec3(0.60, 0.50, 0.31) * (0.8 + 0.3 * vnoise(p * 9.0)) * (0.55 + 0.45 * smoothstep(0.95, 0.45, bn + (p.y - uBunker.y) / uBunker.w * -0.35));
      vec3 alb = mix(rough, fairC, fair);
      alb = mix(alb, vec3(0.095, 0.290, 0.095), fringe);
      alb = mix(alb, greenC, green);
      alb = mix(alb, sandC, sand);
      // the moon from the upper left, the sky's own glow, a floodlight on the green
      float ndl = max(dot(n, normalize(vec3(-0.45, 0.75, 0.6))), 0.0);
      vec3 light = vec3(0.10, 0.16, 0.24) * (0.55 + 0.45 * n.y) + vec3(0.42, 0.52, 0.70) * ndl * 0.6;
      vec2 lp = (p - uGreen.xy - vec2(-uSide * 0.7, 0.9)) / (uGreen.z * 1.5);
      light += vec3(1.0, 0.94, 0.78) * exp(-dot(lp, lp) * 1.3) * 1.3;
      // what bursts on the board throws its colour over the course; the lights overhead tint it
      light += uTint * uEnergy * 0.2 + vec3(0.02, 0.11, 0.07) * (0.5 + uEnergy);
      vec3 col = alb * light;
      // wet and dark at the water's edge; mist far back
      col *= 0.4 + 0.6 * smoothstep(0.0, 0.25, h);
      col = mix(col, vec3(0.085, 0.215, 0.280), smoothstep(-13.0, -21.0, vWorld.z) * 0.6);
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  /** A flag that flies: the pole stands at its origin, the cloth streams along +x. */
  const makeFlag = (colour: number, phase: number) => {
    const mat = keep(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { uTime: uniforms.uTime, uColor: { value: new THREE.Color(colour) }, uPhase: { value: phase } },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uPhase;
          varying vec2 vUv; varying float vWave;
          void main() {
            vUv = uv;
            vec3 p = position;
            float w = uv.x;
            float a = uv.x * 6.5 - uTime * 5.2 + uPhase;
            p.z += sin(a) * 0.11 * w;
            p.y += sin(a * 0.7 + 1.0) * 0.035 * w - w * w * 0.05;
            vWave = cos(a) * w;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying vec2 vUv; varying float vWave;
          void main() {
            vec3 col = uColor * (0.78 + 0.34 * vWave) * (0.9 + 0.1 * vUv.y);
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    const cloth = new THREE.Mesh(flagGeo, mat);
    return { cloth, mat };
  };
  const flagGeo = keep(new THREE.PlaneGeometry(1, 0.62, 10, 3).translate(0.5, 0, 0));
  const pinMat = keep(new THREE.MeshBasicMaterial({ color: 0xe9e4d2 }));
  const pinGeo = keep(new THREE.CylinderGeometry(0.035, 0.035, 1, 6).translate(0, 0.5, 0));
  const cupGeo = keep(new THREE.CircleGeometry(0.17, 14));
  const cupMat = keep(new THREE.MeshBasicMaterial({ color: 0x050805 }));
  const NX = 54;
  const NZ = 40;
  for (const side of [-1, 1]) {
    const lpos: number[] = [];
    const lidx: number[] = [];
    for (let j = 0; j <= NZ; j++) {
      for (let i = 0; i <= NX; i++) {
        const x = side * (9.6 + (i / NX) * 27);
        const z = -2.6 - (j / NZ) * 18;
        lpos.push(x, LAKE_Y + landH(x, z), z);
        if (i < NX && j < NZ) {
          const a = j * (NX + 1) + i;
          const b = a + NX + 1;
          if (side > 0) lidx.push(a, a + 1, b, a + 1, b + 1, b);
          else lidx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const landGeo = keep(new THREE.BufferGeometry());
    landGeo.setAttribute("position", new THREE.Float32BufferAttribute(lpos, 3));
    landGeo.setIndex(lidx);
    landGeo.computeVertexNormals();
    const g = greenAt(side);
    const b = bunkerAt(side);
    const land = new THREE.Mesh(
      landGeo,
      keep(
        new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          uniforms: { ...uniforms, uGreen: { value: new THREE.Vector3(g.x, g.z, g.r) }, uBunker: { value: new THREE.Vector4(b.x, b.z, b.rx, b.rz) }, uSide: { value: side }, uLakeY: { value: LAKE_Y } },
          vertexShader: "varying vec3 vWorld; varying vec3 vNrm; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vNrm = normal; gl_Position = projectionMatrix * viewMatrix * w; }",
          fragmentShader: landFrag,
        }),
      ),
    );
    land.frustumCulled = false;
    group.add(land);
    // the pin: a little back of the green's middle, its flag streaming toward the water
    const px = g.x + side * 0.35;
    const pz = g.z - 0.5;
    const py = LAKE_Y + landH(px, pz);
    const pin = new THREE.Mesh(pinGeo, pinMat);
    pin.position.set(px, py, pz);
    pin.scale.set(1, 2.7, 1);
    group.add(pin);
    const flag = makeFlag(side < 0 ? 0xff3b30 : 0xffd21f, side * 1.7);
    flag.cloth.position.set(px, py + 2.36, pz);
    flag.cloth.scale.set(-side * 1.05, 1, 1);
    group.add(flag.cloth);
    const cup = new THREE.Mesh(cupGeo, cupMat);
    cup.position.set(px, py + 0.03, pz);
    cup.rotation.x = -Math.PI / 2 + 0.2;
    group.add(cup);
  }

  // --- pines behind the greens and along the shores ---------------------------------------------------------
  const pineMat = keep(new THREE.MeshStandardMaterial({ color: 0x0e3524, roughness: 0.95, flatShading: true, envMapIntensity: 0.25 }));
  const trunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 1 }));
  const tierGeo = keep(new THREE.ConeGeometry(1, 1, 7));
  const trunkGeo = keep(new THREE.CylinderGeometry(0.12, 0.17, 1, 6));
  // (every tier of every pine is one instance: two draw calls for the whole wood)
  const tierMs: THREE.Matrix4[] = [];
  const trunkMs: THREE.Matrix4[] = [];
  const pine = (x: number, z: number, h: number, lean: number) => {
    const tree = new THREE.Matrix4().compose(new THREE.Vector3(x, LAKE_Y + landH(x, z) - 0.15, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, lean)), new THREE.Vector3(1, 1, 1));
    const part = (list: THREE.Matrix4[], y: number, sx: number, sy: number, ry: number) => {
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(0, y, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sx)).premultiply(tree));
    };
    part(trunkMs, h * 0.15, h * 0.16, h * 0.3, 0);
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      part(tierMs, h * (0.2 + 0.74 * t), h * (0.30 - 0.22 * t), h * (0.36 - 0.1 * t), i * 0.9);
    }
  };
  for (const side of [-1, 1]) {
    pine(side * 11.7, -10.6, 6.0, side * 0.03);
    pine(side * 15.3, -10.4, 8.0, -side * 0.02);
    pine(side * 18.0, -8.4, 6.2, side * 0.04);
    pine(side * 19.8, -11.2, 10.2, 0);
    pine(side * 22.6, -8.8, 7.6, -side * 0.03);
    pine(side * 25.5, -12, 12, side * 0.02);
    pine(side * 21.6, -5.6, 5.2, side * 0.05);
    pine(side * 28.5, -7, 8.8, 0);
  }
  for (const [geo, mat, list] of [
    [tierGeo, pineMat, tierMs],
    [trunkGeo, trunkMat, trunkMs],
  ] as const) {
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);
  }

  // --- the tee deck ----------------------------------------------------------------------------------------
  const wood = getRusticWoodTextures();
  const deckMap = wood?.map ? wood.map.clone() : null;
  const deckBump = wood?.bumpMap ? wood.bumpMap.clone() : null;
  for (const t of [deckMap, deckBump]) {
    if (!t) continue;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.4, 3.6);
    t.needsUpdate = true;
    keep(t);
  }
  const deckMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x8a6a52, map: deckMap, bumpMap: deckBump, bumpScale: 0.6, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.9 }),
  );
  const deck = new THREE.Mesh(keep(new THREE.BoxGeometry(21, 0.5, 16)), deckMat);
  deck.position.set(0, DECK_Y - 0.25, 5.2);
  group.add(deck);
  const darkWood = keep(new THREE.MeshStandardMaterial({ color: 0x2b1c16, map: deckMap, roughness: 0.7, envMapIntensity: 0.7 }));
  const pileGeo = keep(new THREE.CylinderGeometry(0.34, 0.38, 3.4, 10));
  for (const x of [-10.2, -5.1, 0, 5.1, 10.2]) {
    const pile = new THREE.Mesh(pileGeo, darkWood);
    pile.position.set(x, DECK_Y - 1.4, -2.55);
    group.add(pile);
  }
  const fascia = new THREE.Mesh(keep(new THREE.BoxGeometry(21.3, 0.62, 0.3)), darkWood);
  fascia.position.set(0, DECK_Y - 0.26, -2.9);
  group.add(fascia);
  // the tee: turf laid on the deck, mown in bands, a marker either side of the ball's run
  const turfMap = canvasTexture(256, 256, (c) => {
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i % 2 ? "#1f7435" : "#18602b";
      c.fillRect(0, i * 64, 256, 64);
    }
    for (let i = 0; i < 5200; i++) {
      c.fillStyle = i % 2 ? "rgba(190,255,170,0.07)" : "rgba(0,20,0,0.10)";
      c.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 3);
    }
  });
  if (turfMap) {
    keep(turfMap);
    turfMap.wrapS = turfMap.wrapT = THREE.RepeatWrapping;
    turfMap.repeat.set(4, 3);
  }
  const turf = new THREE.Mesh(keep(new THREE.PlaneGeometry(14.2, 15.4)), keep(new THREE.MeshStandardMaterial({ color: 0xb9c4b4, map: turfMap, roughness: 1, metalness: 0, envMapIntensity: 0.12 })));
  turf.rotation.x = -Math.PI / 2;
  turf.position.set(0, DECK_Y + 0.012, 5.2);
  group.add(turf);
  const markerGeo = keep(new THREE.SphereGeometry(0.2, 16, 12));
  const markerMat = keep(new THREE.MeshStandardMaterial({ color: 0xd8262a, roughness: 0.28, metalness: 0.05, envMapIntensity: 1.1 }));
  for (const side of [-1, 1]) {
    const marker = new THREE.Mesh(markerGeo, markerMat);
    marker.position.set(side * 1.6, DECK_Y + 0.2, 7.4);
    group.add(marker);
  }
  // a golf bag by the right-hand lantern
  {
    const bag = new THREE.Group();
    bag.position.set(9.75, DECK_Y, 3.1);
    bag.rotation.set(0.05, -0.35, -0.07);
    const cloth = keep(new THREE.MeshStandardMaterial({ color: 0x135a34, roughness: 0.6, envMapIntensity: 0.5 }));
    const leather = keep(new THREE.MeshStandardMaterial({ color: 0xb37a3a, roughness: 0.5, envMapIntensity: 0.6 }));
    const steel = keep(new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.22, metalness: 1, envMapIntensity: 1.2 }));
    const black = keep(new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.25, metalness: 0.3, envMapIntensity: 1.2 }));
    const body = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.46, 0.4, 2.3, 18)), cloth);
    body.position.y = 1.15;
    bag.add(body);
    const ringGeo = keep(new THREE.TorusGeometry(0.455, 0.055, 8, 22));
    for (const [y, r] of [[2.28, 1.02], [1.5, 1.0], [0.1, 0.9]] as const) {
      const ring = new THREE.Mesh(ringGeo, leather);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      ring.scale.setScalar(r);
      bag.add(ring);
    }
    const pocket = new THREE.Mesh(keep(new THREE.BoxGeometry(0.56, 0.86, 0.26)), cloth);
    pocket.position.set(0, 0.86, 0.38);
    bag.add(pocket);
    const pocketTrim = new THREE.Mesh(keep(new THREE.BoxGeometry(0.58, 0.07, 0.28)), leather);
    pocketTrim.position.set(0, 1.2, 0.38);
    bag.add(pocketTrim);
    const shaftGeo = keep(new THREE.CylinderGeometry(0.022, 0.022, 1, 6).translate(0, 0.5, 0));
    const ironGeo = keep(new THREE.BoxGeometry(0.24, 0.1, 0.05));
    const woodGeo = keep(new THREE.SphereGeometry(0.15, 14, 10));
    const clubs: [number, number, number, number, boolean][] = [
      [-0.2, 0.1, 1.15, 0.12, false],
      [0.05, -0.2, 1.3, -0.05, true],
      [0.22, 0.08, 1.05, -0.14, false],
      [-0.05, 0.22, 0.95, 0.02, false],
      [0.18, -0.16, 1.2, -0.1, false],
      [-0.22, -0.12, 1.42, 0.1, true],
    ];
    for (const [cx, cz, len, tilt, isWood] of clubs) {
      const club = new THREE.Group();
      club.position.set(cx, 2.2, cz);
      club.rotation.set(cz * 0.25, 0, tilt);
      const shaft = new THREE.Mesh(shaftGeo, steel);
      shaft.scale.y = len;
      club.add(shaft);
      const head = new THREE.Mesh(isWood ? woodGeo : ironGeo, isWood ? black : steel);
      head.position.set(isWood ? 0.1 : 0.1, len + 0.04, 0);
      if (isWood) head.scale.set(1.35, 0.85, 1.05);
      else head.rotation.z = 0.5;
      club.add(head);
      bag.add(club);
    }
    group.add(bag);
  }
  // a stack of range balls by the left-hand one
  {
    const tray = new THREE.Mesh(keep(new THREE.BoxGeometry(2.0, 0.12, 2.0)), darkWood);
    tray.position.set(-9.75, DECK_Y + 0.06, 3.1);
    tray.rotation.y = 0.3;
    group.add(tray);
    const r = 0.21;
    const spots: THREE.Matrix4[] = [];
    for (let layer = 0; layer < 4; layer++) {
      const n = 4 - layer;
      for (let a = 0; a < n; a++) {
        for (let b = 0; b < n; b++) {
          spots.push(new THREE.Matrix4().setPosition((a - (n - 1) / 2) * 2 * r, 0.12 + r + layer * r * 1.42, (b - (n - 1) / 2) * 2 * r));
        }
      }
    }
    const stack = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(r, 14, 10)), keep(new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.32, envMapIntensity: 0.9 })), spots.length);
    spots.forEach((m, i) => stack.setMatrixAt(i, m));
    stack.position.set(-9.75, DECK_Y, 3.1);
    stack.rotation.y = 0.3;
    group.add(stack);
  }

  // --- the board: a pane of dark glass in a frame of walnut and gold --------------------------------------
  const gold = keep(new THREE.MeshStandardMaterial({ color: 0xe0a040, metalness: 1, roughness: 0.38, envMapIntensity: 0.7 }));
  const frameMap = wood?.map ? wood.map.clone() : null;
  if (frameMap) {
    frameMap.wrapS = frameMap.wrapT = THREE.RepeatWrapping;
    frameMap.repeat.set(0.11, 0.42);
    frameMap.rotation = Math.PI / 2;
    frameMap.needsUpdate = true;
    keep(frameMap);
  }
  const walnut = keep(new THREE.MeshStandardMaterial({ color: 0x7c4a30, map: frameMap, roughness: 0.46, metalness: 0.05, envMapIntensity: 0.8 }));
  const boardH = TOP_Y - DECK_Y;
  const backplate = keep(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: uniforms.uTime, uLimit: { value: TOP_Y - (0.5 + (MAX_ROWS - 1) * ROW_H) - 0.5 }, uSize: { value: new THREE.Vector2(COLS, boardH) }, uDanger: { value: 0 }, uFlash: { value: 0 } },
      vertexShader: SCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uLimit; uniform vec2 uSize; uniform float uDanger; uniform float uFlash;
        varying vec2 vUv; varying vec3 vWorld;
        void main() {
          vec2 q = (vUv - 0.5) * uSize;
          vec3 col = mix(vec3(0.020, 0.040, 0.105), vec3(0.012, 0.022, 0.070), vUv.y);
          // a soft pool of light where the launcher stands
          float pool = exp(-length(vec2(q.x * 0.55, vWorld.y + 0.2)) * 0.42);
          col += vec3(0.10, 0.30, 0.42) * pool * 0.55;
          // faint sheen sweeping across the glass
          float sheen = smoothstep(0.0, 1.0, 1.0 - abs(fract((vWorld.x * 0.5 + vWorld.y) * 0.045 - uTime * 0.035) - 0.5) * 8.0);
          col += vec3(0.05, 0.11, 0.16) * sheen * 0.35;
          // the edges darker, as glass set in a frame
          float edge = min(min(vUv.x, 1.0 - vUv.x) * uSize.x, min(vUv.y, 1.0 - vUv.y) * uSize.y);
          col *= 0.62 + 0.38 * smoothstep(0.0, 1.6, edge);
          // the line bubbles may not hang below
          float ld = abs(vWorld.y - uLimit);
          float dash = step(0.5, fract(vWorld.x * 0.9 + uTime * 0.12));
          vec3 lineCol = mix(vec3(0.30, 0.85, 1.0), vec3(1.0, 0.25, 0.20), uDanger);
          col += lineCol * (smoothstep(0.035, 0.0, ld) * mix(dash, 1.0, uFlash) * (0.75 + 1.6 * uFlash) + exp(-ld * 9.0) * (0.07 * (1.0 + 2.0 * uDanger) + 0.45 * uFlash));
          gl_FragColor = vec4(col, mix(0.86, 0.95, vUv.y));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  const plate = new THREE.Mesh(keep(new THREE.PlaneGeometry(COLS, boardH)), backplate);
  plate.position.set(0, DECK_Y + boardH / 2, 0);
  plate.renderOrder = -5;
  group.add(plate);

  const pillarGeo = keep(new THREE.ExtrudeGeometry(roundedRectShape(0.9, 1.25, 0.2), { depth: boardH + 0.84, bevelEnabled: false, curveSegments: 6 }));
  const wallGlow: [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial] = [
    keep(new THREE.MeshBasicMaterial({ color: 0x48e6ff, transparent: true, opacity: 0.5, toneMapped: false })),
    keep(new THREE.MeshBasicMaterial({ color: 0x48e6ff, transparent: true, opacity: 0.5, toneMapped: false })),
  ];
  const stripGeo = keep(new THREE.BoxGeometry(0.05, boardH - 0.6, 0.12));
  const trimGeo = keep(new THREE.BoxGeometry(0.1, boardH + 0.5, 0.1));
  const footGeo = keep(new THREE.BoxGeometry(1.14, 0.28, 1.5));
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, walnut);
    pillar.rotation.x = -Math.PI / 2;
    pillar.position.set(side * (HALF_W + 0.45), DECK_Y, 0.45);
    group.add(pillar);
    const strip = new THREE.Mesh(stripGeo, wallGlow[side < 0 ? 0 : 1]);
    strip.position.set(side * (HALF_W - 0.01), DECK_Y + boardH / 2, BUBBLE_Z);
    group.add(strip);
    for (const zz of [1.08, -0.16]) {
      const trim = new THREE.Mesh(trimGeo, gold);
      trim.position.set(side * (HALF_W + 0.03), DECK_Y + boardH / 2 + 0.2, zz);
      group.add(trim);
    }
    // a gold foot on each pillar
    const foot = new THREE.Mesh(footGeo, gold);
    foot.position.set(side * (HALF_W + 0.45), DECK_Y + 0.14, 0.45);
    group.add(foot);
  }
  const beam = new THREE.Mesh(keep(new THREE.ExtrudeGeometry(roundedRectShape(COLS + 2.3, 0.84, 0.26), { depth: 1.3, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 6 })), walnut);
  beam.position.set(0, TOP_Y + 0.42, -0.2);
  group.add(beam);
  const beamTrim = new THREE.Mesh(keep(new THREE.BoxGeometry(COLS + 0.1, 0.1, 0.1)), gold);
  beamTrim.position.set(0, TOP_Y + 0.02, 1.08);
  group.add(beamTrim);
  // the crest: an arch of gold with a gem that takes the colour of the bubble in play
  const crestShape = new THREE.Shape();
  crestShape.moveTo(-2.3, 0);
  crestShape.quadraticCurveTo(-1.3, 0.08, -0.8, 0.4);
  crestShape.quadraticCurveTo(0, 0.8, 0.8, 0.4);
  crestShape.quadraticCurveTo(1.3, 0.08, 2.3, 0);
  crestShape.lineTo(-2.3, 0);
  const bronze = keep(new THREE.MeshStandardMaterial({ color: 0x9a6a2c, metalness: 0.85, roughness: 0.55, envMapIntensity: 0.45 }));
  const crest = new THREE.Mesh(keep(new THREE.ExtrudeGeometry(crestShape, { depth: 0.5, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 14 })), bronze);
  crest.position.set(0, TOP_Y + 0.84, 0.25);
  group.add(crest);
  const crestGem = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(0.24, 1)), keep(new THREE.MeshBasicMaterial({ color: 0x66e8ff, toneMapped: false })));
  crestGem.position.set(0, TOP_Y + 1.06, 0.86);
  crestGem.scale.set(1, 1, 0.55);
  group.add(crestGem);

  // --- the lane and ramp the golf ball runs up ------------------------------------------------------------
  const laneY = DECK_Y + 0.06;
  const rampR = 1.25;
  const rampZ = 1.85; // where the lane starts to curve up
  const laneStartZ = 10.5;
  const flatLen = laneStartZ - rampZ;
  const arcLen = (Math.PI / 2) * rampR;
  const riseLen = Math.max(0.01, 0 - (laneY + rampR)) + 0.001;
  const total = flatLen + arcLen + riseLen;
  const lanePoint = (t: number, out: THREE.Vector3, lift = 0): THREE.Vector3 => {
    const s = THREE.MathUtils.clamp(t, 0, 1) * total;
    if (s <= flatLen) return out.set(0, laneY + lift, laneStartZ - s);
    if (s <= flatLen + arcLen) {
      const a = (s - flatLen) / rampR;
      return out.set(0, laneY + rampR * (1 - Math.cos(a)) + lift * Math.cos(a), rampZ - rampR * Math.sin(a) + lift * Math.sin(a));
    }
    return out.set(0, laneY + rampR + (s - flatLen - arcLen), rampZ - rampR + lift);
  };
  const laneW = 1.5;
  const segs = 64;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const tmp = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    lanePoint(t, tmp);
    pos.push(-laneW / 2, tmp.y, tmp.z, laneW / 2, tmp.y, tmp.z);
    uvs.push(0, (t * total) / 1.5, 1, (t * total) / 1.5);
    if (i < segs) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const laneGeo = keep(new THREE.BufferGeometry());
  laneGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  laneGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  laneGeo.setIndex(idx);
  laneGeo.computeVertexNormals();
  const drawArrow = (c: CanvasRenderingContext2D, colour: string, width: number) => {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(32, 88);
    c.lineTo(64, 50);
    c.lineTo(96, 88);
    c.stroke();
  };
  const laneMap = canvasTexture(128, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, "#0c3f1f");
    g.addColorStop(0.5, "#1c7a3a");
    g.addColorStop(1, "#0c3f1f");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    // (mown in bands, as a green is)
    c.fillStyle = "rgba(255,255,255,0.07)";
    c.fillRect(0, 0, 128, 64);
    drawArrow(c, "#eaffd8", 12);
  });
  const laneArrows = canvasTexture(128, 128, (c) => {
    c.fillStyle = "#000";
    c.fillRect(0, 0, 128, 128);
    drawArrow(c, "#ffffff", 12);
  });
  for (const t of [laneMap, laneArrows]) {
    if (!t) continue;
    keep(t);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  const laneMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: laneMap, emissive: 0x5fdcff, emissiveMap: laneArrows, emissiveIntensity: 1.25, roughness: 0.4, metalness: 0.0, envMapIntensity: 0.35, side: THREE.DoubleSide }));
  group.add(new THREE.Mesh(laneGeo, laneMat));
  // rails along the lane
  class LaneCurve extends THREE.Curve<THREE.Vector3> {
    private x: number;
    constructor(x: number) {
      super();
      this.x = x;
    }
    getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
      lanePoint(t, target, 0.1);
      target.x = this.x;
      return target;
    }
  }
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(keep(new THREE.TubeGeometry(new LaneCurve(side * (laneW / 2 + 0.04)), 72, 0.09, 8, false)), gold);
    group.add(rail);
  }
  // the ramp's body under the curve
  const rampBody = new THREE.Mesh(keep(new THREE.BoxGeometry(laneW + 0.5, rampR + 0.1, 0.55)), walnut);
  rampBody.position.set(0, laneY + (rampR + 0.1) / 2 - 0.05, rampZ - rampR - 0.3);
  group.add(rampBody);

  // --- the launcher: a dial behind the waiting bubble, with a needle that swings to the aim -----------------
  const dialTex = canvasTexture(512, 256, (c) => {
    c.clearRect(0, 0, 512, 256);
    c.translate(256, 250);
    c.strokeStyle = "rgba(127,233,255,0.9)";
    c.lineCap = "round";
    for (let i = -12; i <= 12; i++) {
      const a = (i / 12) * 1.2;
      const major = i % 3 === 0;
      c.lineWidth = major ? 5 : 2.5;
      c.globalAlpha = major ? 0.95 : 0.55;
      const r0 = major ? 196 : 210;
      c.beginPath();
      c.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0);
      c.lineTo(Math.sin(a) * 232, -Math.cos(a) * 232);
      c.stroke();
    }
    c.globalAlpha = 0.5;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(0, 0, 240, Math.PI + (Math.PI / 2 - 1.2), 2 * Math.PI - (Math.PI / 2 - 1.2));
    c.stroke();
  });
  if (dialTex) keep(dialTex);
  const dial = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.4, 2.2)), keep(new THREE.MeshBasicMaterial({ map: dialTex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.8 })));
  dial.position.set(0, 1.07, 0.06);
  group.add(dial);
  const cup = new THREE.Mesh(keep(new THREE.TorusGeometry(0.64, 0.085, 12, 48)), gold);
  cup.position.set(0, 0, BUBBLE_Z);
  group.add(cup);
  const needle = new THREE.Group();
  needle.position.set(0, 0, BUBBLE_Z - 0.25);
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 2.05);
  arrowShape.lineTo(0.2, 1.62);
  arrowShape.lineTo(0.06, 1.66);
  arrowShape.lineTo(0.05, 0.8);
  arrowShape.lineTo(-0.05, 0.8);
  arrowShape.lineTo(-0.06, 1.66);
  arrowShape.lineTo(-0.2, 1.62);
  arrowShape.lineTo(0, 2.05);
  const arrow = new THREE.Mesh(keep(new THREE.ShapeGeometry(arrowShape)), keep(new THREE.MeshBasicMaterial({ color: 0xbff6ff, toneMapped: false, transparent: true, opacity: 0.95 })));
  needle.add(arrow);
  group.add(needle);

  // --- lanterns on posts either side of the board --------------------------------------------------------
  const glowTex = getSoftGlowTexture();
  const lanterns: BubbleStage["lanterns"] = [];
  for (const side of [-1, 1]) {
    const x = side * (HALF_W + 2.35);
    const post = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.13, 0.17, 5.6, 10)), darkWood);
    post.position.set(x, DECK_Y + 2.8, 1.4);
    group.add(post);
    const arm = new THREE.Mesh(keep(new THREE.BoxGeometry(1.2, 0.12, 0.12)), darkWood);
    arm.position.set(x - side * 0.5, DECK_Y + 5.5, 1.4);
    group.add(arm);
    const lx = x - side * 1.0;
    const ly = DECK_Y + 4.75;
    const cage = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.3, 0.24, 0.62, 6, 1, true)), keep(new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.6, metalness: 0.6, wireframe: false, transparent: true, opacity: 0.55, side: THREE.DoubleSide })));
    cage.position.set(lx, ly, 1.4);
    group.add(cage);
    const lid = new THREE.Mesh(keep(new THREE.ConeGeometry(0.4, 0.28, 6)), gold);
    lid.position.set(lx, ly + 0.45, 1.4);
    group.add(lid);
    const chain = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 4)), gold);
    chain.position.set(lx, ly + 0.68, 1.4);
    group.add(chain);
    const core = keep(new THREE.MeshBasicMaterial({ color: 0xffd28a, toneMapped: false }));
    const flame = new THREE.Mesh(keep(new THREE.SphereGeometry(0.16, 12, 10)), core);
    flame.position.set(lx, ly - 0.02, 1.4);
    group.add(flame);
    const glow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa64a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    glow.position.set(lx, ly, 1.5);
    glow.scale.setScalar(4.2);
    group.add(glow);
    const light = new THREE.PointLight(0xffb066, 30, 22, 1.8);
    light.position.set(lx, ly, 2.2);
    group.add(light);
    lanterns.push({ light, glow, core });
  }

  // --- strings of lights from the frame's corners out to the pines ---------------------------------------------
  const bulbGeo = keep(new THREE.SphereGeometry(0.12, 10, 8));
  const bulbMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const bulbTints = [new THREE.Color(1.0, 0.78, 0.42), new THREE.Color(1.0, 0.25, 0.2), new THREE.Color(1.0, 0.86, 0.5), new THREE.Color(0.25, 0.95, 0.45), new THREE.Color(1.0, 0.78, 0.42), new THREE.Color(0.3, 0.6, 1.0)];
  const bulbs: { p: THREE.Vector3; tint: THREE.Color; phase: number }[] = [];
  const wireMat = keep(new THREE.MeshBasicMaterial({ color: 0x0a0c12 }));
  class Swag extends THREE.Curve<THREE.Vector3> {
    private a: THREE.Vector3;
    private b: THREE.Vector3;
    private sag: number;
    constructor(a: THREE.Vector3, b: THREE.Vector3, sag: number) {
      super();
      this.a = a;
      this.b = b;
      this.sag = sag;
    }
    getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
      target.lerpVectors(this.a, this.b, t);
      target.y -= this.sag * Math.sin(Math.PI * t);
      return target;
    }
  }
  for (const side of [-1, 1]) {
    const corner = new THREE.Vector3(side * (HALF_W + 0.95), TOP_Y + 0.7, 0.5);
    for (const [end, sag, count] of [
      [new THREE.Vector3(side * 15.3, LAKE_Y + landH(side * 15.3, -10.4) + 7.3, -10.2), 1.5, 12],
      [new THREE.Vector3(side * 26, DECK_Y + 16, -5), 2.6, 17],
    ] as const) {
      const curve = new Swag(corner, end, sag);
      group.add(new THREE.Mesh(keep(new THREE.TubeGeometry(curve, 24, 0.022, 4, false)), wireMat));
      for (let i = 1; i <= count; i++) {
        const p = curve.getPoint(i / (count + 1));
        p.y -= 0.12;
        bulbs.push({ p, tint: bulbTints[(bulbs.length + (side > 0 ? 3 : 0)) % bulbTints.length], phase: bulbs.length * 1.7 });
      }
    }
  }
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbs.length);
  bulbInst.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(bulbs.length * 3), 3);
  bulbs.forEach((b, i) => bulbInst.setMatrixAt(i, new THREE.Matrix4().setPosition(b.p)));
  bulbInst.frustumCulled = false;
  group.add(bulbInst);
  const bulbGlow = new THREE.InstancedMesh(
    keep(new THREE.PlaneGeometry(1.5, 1.5)),
    keep(new THREE.MeshBasicMaterial({ map: getSoftGlowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, toneMapped: false })),
    bulbs.length,
  );
  bulbGlow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(bulbs.length * 3), 3);
  bulbs.forEach((b, i) => bulbGlow.setMatrixAt(i, new THREE.Matrix4().setPosition(b.p.x, b.p.y, b.p.z + 0.08)));
  bulbGlow.frustumCulled = false;
  bulbGlow.renderOrder = -20;
  group.add(bulbGlow);
  // (when something bursts the whole string takes its colour for a moment)
  const bulbPulse = new THREE.Color(1, 1, 1);
  let bulbPulseAmt = 0;
  const pulse = (colour: THREE.Color, amount: number) => {
    bulbPulse.copy(colour);
    bulbPulseAmt = Math.max(bulbPulseAmt, Math.min(1, amount));
  };
  const bulbCol = new THREE.Color();

  // --- mist drifting over the lake ---------------------------------------------------------------------------
  const mistMat = (seed: number, strength: number) =>
    keep(
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uSeed: { value: seed }, uStrength: { value: strength } },
        transparent: true,
        depthWrite: false,
        vertexShader: SCREEN_VERT,
        fragmentShader:
          SKY_GLSL +
          /* glsl */ `
          uniform float uSeed; uniform float uStrength;
          varying vec2 vUv;
          void main() {
            float n = fbm(vec2(vUv.x * 7.0 + uSeed + uTime * 0.035, vUv.y * 1.6 + uSeed * 2.0));
            float band = smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.35, vUv.y) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
            float a = smoothstep(0.38, 0.8, n) * band * uStrength;
            // the lights overhead colour it
            vec3 col = mix(vec3(0.30, 0.50, 0.62), vec3(0.20, 0.85, 0.62), 0.25 + 0.35 * clamp(uEnergy, 0.0, 1.0));
            gl_FragColor = vec4(col, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
  for (const [z, w, hgt, seed, strength] of [
    [-34, 150, 7, 2.7, 0.3],
    [-20, 110, 5, 9.1, 0.24],
    [-9, 80, 3.6, 5.3, 0.18],
  ] as const) {
    const mist = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, hgt)), mistMat(seed, strength));
    mist.position.set(seed * 2 - 10, LAKE_Y + hgt * 0.42, z);
    mist.renderOrder = -70 + Math.round(z / 10);
    group.add(mist);
  }

  // --- bursts of light: three lamps that flare where something breaks and die at once -------------------------
  const flares = [0, 1, 2].map(() => {
    const light = new THREE.PointLight(0xffffff, 0, 34, 1.6);
    group.add(light);
    return { light, power: 0 };
  });
  let flareCursor = 0;
  const flash = (x: number, y: number, z: number, colour: THREE.Color, strength: number) => {
    const f = flares[flareCursor];
    flareCursor = (flareCursor + 1) % flares.length;
    f.light.position.set(x, y, z);
    f.light.color.copy(colour).lerp(new THREE.Color(1, 1, 1), 0.35);
    f.power = Math.max(f.power, strength);
  };
  const accent = new THREE.Color(0x5fdcff);
  const accentTarget = new THREE.Color(0x5fdcff);
  const setAccent = (colour: THREE.Color) => {
    accentTarget.copy(colour).lerp(new THREE.Color(1, 1, 1), 0.25);
  };

  // --- light ------------------------------------------------------------------------------------------------
  group.add(new THREE.HemisphereLight(0x8fb8ff, 0x141018, 0.75));
  const moon = new THREE.DirectionalLight(0xbdd4ff, 1.5);
  moon.position.set(-9, 15, 12);
  group.add(moon);
  const key = new THREE.DirectionalLight(0xffe6c8, 1.1);
  key.position.set(3, 9, 22);
  group.add(key);
  const fill = new THREE.PointLight(0x58e0ff, 3.5, 10, 1.6);
  fill.position.set(0, 1.6, 4.0);
  group.add(fill);

  return {
    group,
    uniforms,
    wallGlow,
    lanterns,
    laneArrows,
    needle,
    crestGem,
    backplate,
    lanePoint,
    setAccent,
    flash,
    pulse,
    update(dt: number, time: number) {
      uniforms.uTime.value = time;
      bulbPulseAmt = Math.max(0, bulbPulseAmt - dt * 2.2);
      const bc = bulbInst.instanceColor as THREE.InstancedBufferAttribute;
      const gc = bulbGlow.instanceColor as THREE.InstancedBufferAttribute;
      bulbs.forEach((b, i) => {
        // each bulb glimmers on its own; a burst runs along the string as a wave
        const twinkle = 0.78 + 0.22 * Math.sin(time * 2.1 + b.phase) + 0.12 * Math.sin(time * 5.3 + b.phase * 2.3);
        const wave = bulbPulseAmt * (0.6 + 0.4 * Math.sin(time * 16 - i * 0.9));
        bulbCol.copy(b.tint).lerp(bulbPulse, Math.min(1, wave)).multiplyScalar((2.4 + 1.8 * wave) * twinkle);
        bc.setXYZ(i, bulbCol.r, bulbCol.g, bulbCol.b);
        gc.setXYZ(i, bulbCol.r * 0.4, bulbCol.g * 0.4, bulbCol.b * 0.4);
      });
      bc.needsUpdate = true;
      gc.needsUpdate = true;
      accent.lerp(accentTarget, Math.min(1, dt * 6));
      laneMat.emissive.copy(accent);
      (crestGem.material as THREE.MeshBasicMaterial).color.copy(accent);
      for (const m of wallGlow) m.color.copy(accent);
      for (const f of flares) {
        f.power = Math.max(0, f.power - dt * Math.max(60, f.power * 7));
        f.light.intensity = f.power;
      }
      if (laneArrows) laneArrows.offset.y = -time * 0.55;
      if (laneMap) laneMap.offset.y = -time * 0.55;
      lanterns.forEach((l, i) => {
        const flicker = 0.9 + 0.07 * Math.sin(time * 7.3 + i * 2.1) + 0.05 * Math.sin(time * 13.7 + i * 5.2);
        l.light.intensity = 30 * flicker;
        l.glow.material.opacity = 0.5 * flicker;
      });
      crestGem.rotation.y = time * 0.8;
      for (const m of wallGlow) m.opacity += (0.42 - m.opacity) * 0.06;
    },
    dispose() {
      scene.environment = null;
      scene.remove(group);
      for (const o of owned) o.dispose();
    },
  };
}
