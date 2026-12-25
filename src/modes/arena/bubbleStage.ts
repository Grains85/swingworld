// Bubble Shooter's stage: a pier on a mountain lake under the northern lights, the framed board the
// bubbles hang in, the lane and ramp the golf ball runs up, the lanterns. Nothing here knows the rules.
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

  // --- mountains: three ridges, the far ones paler, snow on the tops ------------------------------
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
            return 0.30 + 0.42 * n + 0.22 * sharp * sharp;
          }
          void main() {
            float x = vUv.x * 9.0;
            float hgt = ridgeH(x);
            float edge = hgt - vUv.y;
            if (edge < 0.0) discard;
            float slope = ridgeH(x + 0.02) - hgt;
            vec3 rock = mix(vec3(0.020, 0.045, 0.085), vec3(0.060, 0.130, 0.190), uTone);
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
  ridge(-78, 26, 1.3, 1.0, 1.0);
  ridge(-62, 19, 4.1, 0.55, 0.7);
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

  // --- pines on the two shores -----------------------------------------------------------------------
  const pineMat = keep(new THREE.MeshStandardMaterial({ color: 0x0c2a2b, roughness: 0.95, flatShading: true, envMapIntensity: 0.25 }));
  const snowMat = keep(new THREE.MeshStandardMaterial({ color: 0x9fc4d8, roughness: 0.8, flatShading: true, envMapIntensity: 0.4 }));
  const trunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 1 }));
  const rockMat = keep(new THREE.MeshStandardMaterial({ color: 0x1b2a35, roughness: 0.92, flatShading: true, envMapIntensity: 0.3 }));
  const tierGeo = keep(new THREE.ConeGeometry(1, 1, 7));
  const capGeo = keep(new THREE.ConeGeometry(1, 1, 7, 1, true));
  const trunkGeo = keep(new THREE.CylinderGeometry(0.12, 0.17, 1, 6));
  const rockGeo = keep(new THREE.IcosahedronGeometry(1, 1));
  // (every tier of every pine is one instance: three draw calls for the whole forest)
  const tierMs: THREE.Matrix4[] = [];
  const capMs: THREE.Matrix4[] = [];
  const trunkMs: THREE.Matrix4[] = [];
  const pine = (x: number, z: number, h: number, lean: number) => {
    const tree = new THREE.Matrix4().compose(new THREE.Vector3(x, LAKE_Y + 0.5, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, lean)), new THREE.Vector3(1, 1, 1));
    const part = (list: THREE.Matrix4[], y: number, sx: number, sy: number, ry: number) => {
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(0, y, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sx)).premultiply(tree));
    };
    part(trunkMs, h * 0.15, h * 0.16, h * 0.3, 0);
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const r = h * (0.30 - 0.22 * t);
      const th = h * (0.36 - 0.1 * t);
      const y = h * (0.2 + 0.74 * t);
      part(tierMs, y, r, th, i * 0.9);
      // a dusting of snow on the upper side of each tier
      part(capMs, y + th * 0.26, r * 0.72, th * 0.5, i * 0.9);
    }
  };
  const rock = (x: number, z: number, sx: number, sy: number, sz: number, ry: number) => {
    const m = new THREE.Mesh(rockGeo, rockMat);
    m.position.set(x, LAKE_Y + sy * 0.2, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(0.2, ry, 0.1);
    group.add(m);
  };
  for (const side of [-1, 1]) {
    rock(side * 17.5, -9, 8.5, 1.5, 4.5, side * 0.4);
    rock(side * 13.2, -5.5, 3.2, 1.0, 2.2, side * 1.3);
    rock(side * 23, -4, 5, 1.8, 3.4, side * 2.1);
    pine(side * 12.6, -6.2, 5.2, side * 0.03);
    pine(side * 14.8, -8.6, 8.2, -side * 0.02);
    pine(side * 17.4, -7.4, 6.4, side * 0.04);
    pine(side * 19.6, -10.2, 10.5, 0);
    pine(side * 22.4, -8.2, 7.6, -side * 0.03);
    pine(side * 25.5, -11.5, 12, side * 0.02);
    pine(side * 21.2, -4.6, 5.4, side * 0.05);
    pine(side * 28.5, -6.5, 8.8, 0);
  }
  for (const [geo, mat, list] of [
    [tierGeo, pineMat, tierMs],
    [capGeo, snowMat, capMs],
    [trunkGeo, trunkMat, trunkMs],
  ] as const) {
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);
  }

  // --- the pier ----------------------------------------------------------------------------------------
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
        float fh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y); }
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
          // frost creeping in from the frame at the sides and the top: feathery, a few crystals glinting in it
          float rim = min(min(vUv.x, 1.0 - vUv.x) * uSize.x, (1.0 - vUv.y) * uSize.y);
          float feather = fn(q * 1.1) * 0.6 + fn(q * 3.3 + 9.0) * 0.4;
          float frost = smoothstep(0.35, 0.95, feather + (1.0 - smoothstep(0.0, 0.9, rim))) * (1.0 - smoothstep(0.05, 1.1, rim));
          float crystal = pow(fn(q * 26.0 + uTime * 0.12), 12.0) * 2.5;
          col += vec3(0.36, 0.56, 0.74) * frost * (0.20 + crystal);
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
    g.addColorStop(0, "#081434");
    g.addColorStop(0.5, "#12306e");
    g.addColorStop(1, "#081434");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    drawArrow(c, "#bff4ff", 12);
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

  // --- winter on the frame: snow lying on the beam, icicles under its lip ------------------------------------
  const snowLump = keep(new THREE.SphereGeometry(1, 14, 10));
  const snowWhite = keep(new THREE.MeshStandardMaterial({ color: 0xdcecff, roughness: 0.85, envMapIntensity: 0.5, emissive: 0x1c2c48, emissiveIntensity: 0.5 }));
  const lumps: THREE.Matrix4[] = [];
  const lump = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    lumps.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)));
  };
  for (let i = 0; i < 17; i++) {
    const x = -7.1 + i * 0.89;
    // (the crest stands in the middle: the snow lies either side of it)
    if (Math.abs(x) < 2.1) continue;
    const wob = Math.sin(i * 12.9898) * 0.5 + 0.5;
    lump(x, TOP_Y + 0.84, 0.45, 0.62 + wob * 0.2, 0.13 + wob * 0.08, 0.6);
  }
  for (const side of [-1, 1]) {
    lump(side * (HALF_W + 2.35 - 1.0), DECK_Y + 5.3, 1.4, 0.34, 0.1, 0.34); // on each lantern
    lump(side * (HALF_W + 0.45), DECK_Y + 0.3, 1.05, 0.5, 0.1, 0.22); // against each pillar's foot
  }
  const snowInst = new THREE.InstancedMesh(snowLump, snowWhite, lumps.length);
  lumps.forEach((m, i) => snowInst.setMatrixAt(i, m));
  snowInst.frustumCulled = false;
  group.add(snowInst);
  const iceMat = keep(new THREE.MeshStandardMaterial({ color: 0xbfe8ff, roughness: 0.06, metalness: 0.0, envMapIntensity: 2.2, transparent: true, opacity: 0.8, emissive: 0x3a7fb0, emissiveIntensity: 0.55 }));
  const iceGeo = keep(new THREE.ConeGeometry(1, 1, 6));
  const ices: THREE.Matrix4[] = [];
  const down = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
  for (let i = 0; i < 34; i++) {
    const rnd = (n: number) => {
      const v = Math.sin(i * 78.233 + n * 37.719) * 43758.5453;
      return v - Math.floor(v);
    };
    const x = -6.9 + (i / 33) * 13.8 + (rnd(1) - 0.5) * 0.25;
    const len = 0.16 + rnd(2) * rnd(2) * 0.5;
    ices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, TOP_Y + 0.04 - len / 2, 1.06 + rnd(3) * 0.06), down, new THREE.Vector3(0.045 + rnd(4) * 0.03, len, 0.045 + rnd(4) * 0.03)));
  }
  const iceInst = new THREE.InstancedMesh(iceGeo, iceMat, ices.length);
  ices.forEach((m, i) => iceInst.setMatrixAt(i, m));
  iceInst.frustumCulled = false;
  group.add(iceInst);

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
      [new THREE.Vector3(side * 15.2, DECK_Y + 9.6, -8.2), 1.5, 11],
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
