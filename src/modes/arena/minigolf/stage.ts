// How each of the nine holes looks: felt, borders, water, and the piece it is named after (a windmill,
// a giant Dala horse, a loop, a pinball table, a castle, a lighthouse, a volcano, a carousel, a leap).
// What moves is posed from the same clock and the same figures as the rules in holes.ts.
import * as THREE from "three";
import { CUP_R, loopPoint, type Hole, type P } from "./physics";
import { BRIDGE, CAROUSEL, JUMP, MILL, VOLCANO, bridgeUp, buoyX, carouselAngle, millAngle } from "./holes";
import { blockGeometry, borderGeometry, canvasTexture, feltGeometry, feltTexture, merge, rng, shapeOf } from "./build";
import { GROUND_Y } from "./park";
import { SUNSHINE_LOOKS } from "./sunshine";
import { buildSunshine } from "./sunshineStage";
import { getFaluRedPlankTextures, getRusticWoodTextures, getSmokePuffTexture, getSoftGlowTexture } from "../../shared/proceduralTextures";

const TAU = Math.PI * 2;

export type HoleStage = {
  group: THREE.Group;
  /** Ground the park must keep clear (water, buildings). */
  open: P[][];
  /** Tall things that turn to glass when they stand between the camera and the ball. */
  screens: { group: THREE.Object3D; box: THREE.Box3 }[];
  flag: THREE.Group;
  update(clock: number, time: number, dt: number): void;
  bump(i: number): void;
  /** the ball has gone in */
  cheer(): void;
  dispose(): void;
};

type Look = { felt: number; felt2: number; border: number; borderSide?: "wood" | "stone" | "paint"; second?: number };
const LOOKS: Record<string, Look> = {
  windmill: { felt: 0x2f8f46, felt2: 0x37a052, border: 0xf4efe2, borderSide: "paint" },
  hills: { felt: 0x3c9a3a, felt2: 0x47ab43, border: 0xb0713c, borderSide: "wood" },
  loop: { felt: 0x1f7fa8, felt2: 0x258fbb, border: 0xf4efe2, borderSide: "paint", second: 0xe23c2e },
  pinball: { felt: 0x3b2a86, felt2: 0x443198, border: 0xf2b632, borderSide: "paint", second: 0x7d2bd0 },
  castle: { felt: 0x3a8f3d, felt2: 0x429e45, border: 0xa9a294, borderSide: "stone" },
  lighthouse: { felt: 0x2e9a78, felt2: 0x35aa86, border: 0xf4f4f0, borderSide: "paint", second: 0x2b62b0 },
  volcano: { felt: 0x4a8f35, felt2: 0x549e3c, border: 0x4a4240, borderSide: "stone" },
  carousel: { felt: 0xb9364a, felt2: 0xc64257, border: 0xfff3dc, borderSide: "paint", second: 0xf2b632 },
  jump: { felt: 0x2f9447, felt2: 0x38a551, border: 0xb0713c, borderSide: "wood" },
};

const std = (color: number, roughness = 0.6, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const glow = (color: number, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, at?: readonly [number, number, number], parent?: THREE.Object3D, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (at) m.position.set(...at);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  parent?.add(m);
  return m;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (a: number, b: number, h: number, n = 24) => new THREE.CylinderGeometry(a, b, h, n);

function stoneTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (c) => {
    const r = rng(23);
    c.fillStyle = "#7d776b";
    c.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) {
      let x = -((row % 2) * 40) - r() * 20;
      while (x < 512) {
        const w = 62 + r() * 46;
        const v = 165 + r() * 62;
        c.fillStyle = `rgb(${v},${v - 5},${v - 16})`;
        c.beginPath();
        c.roundRect(x + 2, row * 64 + 2, w - 4, 60, 9);
        c.fill();
        for (let k = 0; k < 50; k++) {
          c.fillStyle = r() < 0.5 ? "rgba(60,55,45,0.10)" : "rgba(255,255,245,0.12)";
          c.fillRect(x + 4 + r() * (w - 12), row * 64 + 5 + r() * 52, 2 + r() * 5, 2 + r() * 4);
        }
        x += w;
      }
    }
  });
}

/** Water that catches the low sun: two ripples drifting across each other. */
function waterMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const mat = std(0x1d6d7c, 0.07, { metalness: 0.1, envMapIntensity: 2.2 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = "varying vec2 vWp;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xz;");
    s.fragmentShader =
      "uniform float uTime;\nvarying vec2 vWp;\n" +
      s.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          { vec2 p = vWp; vec2 g = vec2(0.0);
            for (int i = 0; i < 5; i++) { float f = float(i); float a = f * 2.4 + 0.6; vec2 d = vec2(cos(a), sin(a)); float k = 2.6 + f * 2.1;
              g += d * cos(dot(p, d) * k + uTime * (0.9 + f * 0.35) + 1.4 * sin(dot(p.yx, d) * 1.1)) * 0.035; }
            normal = normalize(normal + (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz); }`,
        )
        .replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.42, 0.40), 0.4 + 0.4 * sin(vWp.x * 0.9 + sin(vWp.y * 1.3) + uTime * 0.2));");
  };
  return mat;
}

/** The Dala horse, seen from the side, facing +x; about one unit tall. */
function dalaShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.44, 0);
  s.lineTo(-0.24, 0);
  s.bezierCurveTo(-0.22, 0.14, -0.2, 0.27, -0.09, 0.3);
  s.bezierCurveTo(0.0, 0.32, 0.06, 0.31, 0.1, 0.27);
  s.bezierCurveTo(0.16, 0.2, 0.16, 0.1, 0.16, 0);
  s.lineTo(0.36, 0);
  s.bezierCurveTo(0.36, 0.2, 0.38, 0.34, 0.37, 0.48);
  s.bezierCurveTo(0.36, 0.58, 0.35, 0.62, 0.37, 0.68);
  s.bezierCurveTo(0.42, 0.67, 0.48, 0.62, 0.54, 0.6);
  s.bezierCurveTo(0.62, 0.59, 0.64, 0.68, 0.59, 0.73);
  s.bezierCurveTo(0.52, 0.82, 0.44, 0.93, 0.34, 0.96);
  s.lineTo(0.31, 1.04);
  s.lineTo(0.25, 0.97);
  s.bezierCurveTo(0.1, 0.93, 0.05, 0.8, 0.0, 0.7);
  s.bezierCurveTo(-0.08, 0.6, -0.26, 0.66, -0.36, 0.64);
  s.bezierCurveTo(-0.5, 0.6, -0.52, 0.42, -0.5, 0.3);
  s.bezierCurveTo(-0.47, 0.2, -0.45, 0.1, -0.44, 0);
  return s;
}

function dalaTexture(base: string): THREE.CanvasTexture {
  // (drawn in the shape's own measure: x -0.6..0.7, y 0..1.1)
  const tex = canvasTexture(1024, 1024, (c) => {
    c.fillStyle = base;
    c.fillRect(0, 0, 1024, 1024);
    const X = (x: number) => ((x + 0.6) / 1.3) * 1024;
    const Y = (y: number) => 1024 - (y / 1.1) * 1024;
    const petal = (x: number, y: number, a: number, len: number, w: number, col: string) => {
      c.save();
      c.translate(X(x), Y(y));
      c.rotate(a);
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(w, -len * 0.35, w * 0.8, -len * 0.85, 0, -len);
      c.bezierCurveTo(-w * 0.8, -len * 0.85, -w, -len * 0.35, 0, 0);
      c.fill();
      c.restore();
    };
    const line = (pts: number[][], w: number, col: string) => {
      c.strokeStyle = col;
      c.lineWidth = w;
      c.lineCap = c.lineJoin = "round";
      c.beginPath();
      c.moveTo(X(pts[0][0]), Y(pts[0][1]));
      for (let i = 1; i < pts.length - 1; i++) c.quadraticCurveTo(X(pts[i][0]), Y(pts[i][1]), X((pts[i][0] + pts[i + 1][0]) / 2), Y((pts[i][1] + pts[i + 1][1]) / 2));
      const e = pts[pts.length - 1];
      c.lineTo(X(e[0]), Y(e[1]));
      c.stroke();
    };
    // the saddle, with a flower on it
    c.fillStyle = "#1f5fa8";
    c.beginPath();
    c.ellipse(X(-0.1), Y(0.56), 150, 128, 0, 0, TAU);
    c.fill();
    c.strokeStyle = "#fff6df";
    c.lineWidth = 15;
    c.stroke();
    for (let i = 0; i < 8; i++) petal(-0.1, 0.55, (i / 8) * TAU, 82, 27, i % 2 ? "#ffd44a" : "#fff6df");
    c.fillStyle = "#d8342a";
    c.beginPath();
    c.arc(X(-0.1), Y(0.55), 20, 0, TAU);
    c.fill();
    // bridle and collar
    line([[0.12, 0.94], [0.2, 0.74], [0.38, 0.56]], 30, "#fff6df");
    line([[0.12, 0.94], [0.2, 0.74], [0.38, 0.56]], 13, "#2f8f46");
    line([[0.36, 0.95], [0.44, 0.84], [0.45, 0.7]], 17, "#ffd44a");
    line([[0.45, 0.8], [0.55, 0.7]], 13, "#ffd44a");
    // sweeps of leaves on the flank and the legs
    for (const [x, y, a] of [[-0.36, 0.5, -0.6], [-0.36, 0.5, 0.1], [-0.36, 0.5, 0.8], [0.27, 0.42, -0.5], [0.27, 0.42, 0.4], [-0.34, 0.24, 2.7], [-0.34, 0.24, 3.5], [0.27, 0.24, 2.7], [0.27, 0.24, 3.5]]) petal(x, y, a, 74, 21, "#fff6df");
    for (const [x, y] of [[-0.36, 0.48], [0.27, 0.41], [-0.34, 0.25], [0.27, 0.25]]) {
      c.fillStyle = "#ffd44a";
      c.beginPath();
      c.arc(X(x), Y(y), 18, 0, TAU);
      c.fill();
    }
    line([[-0.5, 0.05], [0.4, 0.05]], 34, "#20201e");
    c.fillStyle = "#20201e";
    c.beginPath();
    c.arc(X(0.4), Y(0.82), 17, 0, TAU);
    c.fill();
  });
  tex.repeat.set(1 / 1.3, 1 / 1.1);
  tex.offset.set(0.6 / 1.3, 0);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function dalaHorse(size: number, map: THREE.Texture): THREE.Mesh {
  const g = new THREE.ExtrudeGeometry(dalaShape(), { depth: 0.16, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.075, bevelSegments: 5, curveSegments: 10 });
  g.translate(0, 0.045, -0.08);
  g.scale(size, size, size);
  // (the picture is laid on from the side: undo the size)
  const uv = g.getAttribute("uv");
  const p = g.getAttribute("position");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / size, p.getY(i) / size);
  const m = new THREE.Mesh(g, std(0xffffff, 0.32, { map, envMapIntensity: 1.1 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

function bannerTexture(a: string, b: string, n = 8): THREE.CanvasTexture {
  return canvasTexture(256, 64, (c) => {
    for (let i = 0; i < n; i++) {
      c.fillStyle = i % 2 ? a : b;
      c.fillRect((i * 256) / n, 0, 256 / n + 1, 64);
    }
  });
}

/** Rounded stones along a shore. */
function stones(points: P[], parent: THREE.Object3D, size = 0.22, color = 0x9b958a): void {
  const r = rng(points.length * 13 + 5);
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.getAttribute("position");
  const seen = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((n) => n.toFixed(2)).join();
    if (!seen.has(key)) seen.set(key, 0.84 + r() * 0.3);
    const k = seen.get(key) ?? 1;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.7, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const im = new THREE.InstancedMesh(geo, std(0xffffff, 0.85), points.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  points.forEach((p, i) => {
    const k = size * (0.6 + r() * 0.9);
    m.compose(new THREE.Vector3(p[0], GROUND_Y + k * 0.18, p[1]), q.setFromEuler(new THREE.Euler(r() * 0.5, r() * 6, r() * 0.5)), new THREE.Vector3(k * (0.9 + r() * 0.5), k, k));
    im.setMatrixAt(i, m);
    im.setColorAt(i, c.setHex(color).multiplyScalar(0.75 + r() * 0.45));
  });
  im.castShadow = im.receiveShadow = true;
  parent.add(im);
}

/** A pond or a river: its water a hair above the lawn, stones along its edge, clear of the lanes. */
function pond(ring: P[], water: THREE.Material, parent: THREE.Object3D, skip: (x: number, z: number) => boolean): void {
  const g = new THREE.ShapeGeometry(shapeOf(ring));
  g.rotateX(-Math.PI / 2);
  const m = mesh(g, water, [0, GROUND_Y + 0.03, 0], parent, false);
  m.receiveShadow = true;
  const edge: P[] = [];
  const r = rng(ring.length + 3);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3));
    for (let k = 0; k < n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n + (r() - 0.5) * 0.16;
      const z = a[1] + ((b[1] - a[1]) * k) / n + (r() - 0.5) * 0.16;
      if (Math.abs(x) < 18 && !skip(x, z)) edge.push([x, z]);
    }
  }
  stones(edge, parent);
}

function wavyBand(x0: number, x1: number, zNear: number, zFar: number, bend: number): P[] {
  const near: P[] = [];
  const far: P[] = [];
  for (let i = 0; i <= 60; i++) {
    const x = x0 + ((x1 - x0) * i) / 60;
    // (straight where the lane crosses, winding away to the sides)
    const w = Math.max(0, Math.abs(x) - 2.4);
    const off = Math.sin(x * 0.42) * Math.min(1, w * 0.3) * bend;
    near.push([x, zNear + off + 0.25 * Math.min(1, w) * Math.sin(x * 1.3)]);
    far.push([x, zFar + off + 0.3 * Math.min(1, w) * Math.sin(x * 1.1 + 2)]);
  }
  return [...near, ...far.reverse()];
}

export function buildHoleStage(hole: Hole, number: number): HoleStage {
  const group = new THREE.Group();
  const sunny = SUNSHINE_LOOKS[hole.id];
  const look: Look = sunny
    ? { felt: sunny.felt, felt2: new THREE.Color(sunny.felt).lerp(new THREE.Color(0xffffff), 0.08).getHex(), border: sunny.wall, borderSide: "paint" }
    : (LOOKS[hole.id] ?? LOOKS.windmill);
  const time = { value: 0 };
  const open: P[][] = [];
  const screens: HoleStage["screens"] = [];
  const ticks: ((clock: number, t: number, dt: number) => void)[] = [];
  const lamps: { mat: THREE.MeshStandardMaterial; hot: number }[] = [];
  const onCheer: (() => void)[] = [];
  const water = waterMaterial(time);
  const wood = getRusticWoodTextures();
  const falu = getFaluRedPlankTextures();
  const stone = stoneTexture();
  const glowMap = getSoftGlowTexture();
  const white = std(0xf6f1e4, 0.5);
  const inLane = (x: number, z: number) => hole.outlines.some((o) => Math.min(...o.map((p) => p[0])) - 0.35 < x && Math.max(...o.map((p) => p[0])) + 0.35 > x && Math.min(...o.map((p) => p[1])) - 0.35 < z && Math.max(...o.map((p) => p[1])) + 0.35 > z);

  // ---- felt: mown in squares, a sheen when seen along it, a hole where the cup is
  const feltMat = new THREE.MeshPhysicalMaterial({ map: feltTexture(), roughness: sunny ? 0.97 : 0.92, sheen: sunny ? 0.12 : 0.55, sheenRoughness: 0.5, sheenColor: new THREE.Color(look.felt2).lerp(new THREE.Color(0xffffff), sunny ? 0.1 : 0.35), envMapIntensity: sunny ? 0.25 : 0.7 });
  if (feltMat.map) feltMat.map.repeat.set(0.55, 0.55);
  feltMat.onBeforeCompile = (s) => {
    s.uniforms.uCup = { value: new THREE.Vector3(hole.cup[0], hole.cup[1], CUP_R) };
    s.uniforms.uA = { value: new THREE.Color(look.felt) };
    s.uniforms.uB = { value: new THREE.Color(look.felt2) };
    s.uniforms.uHot = { value: hole.id === "volcano" ? new THREE.Vector3(VOLCANO.x, VOLCANO.z, VOLCANO.foot) : new THREE.Vector3(0, 0, 0) };
    s.uniforms.uTime = time;
    s.vertexShader = "varying vec2 vWp;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = position.xz;");
    s.fragmentShader =
      `uniform vec3 uCup; uniform vec3 uA; uniform vec3 uB; uniform vec3 uHot; uniform float uTime; varying vec2 vWp;
      float fh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y); }\n` +
      s.fragmentShader
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n if (distance(vWp, uCup.xy) < uCup.z) discard;\n vec3 lava = vec3(0.0);")
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          { vec2 q = vWp / 0.9; vec2 fw = fwidth(q) + 0.02; vec2 tri = abs(fract(q * 0.5) - 0.5) * 4.0 - 1.0; vec2 sq = clamp(tri / (fw * 2.0), -1.0, 1.0);
            diffuseColor.rgb *= mix(uA, uB, 0.5 + 0.5 * sq.x * sq.y);
            if (uHot.z > 0.0) { float d = distance(vWp, uHot.xy); float rock = 1.0 - smoothstep(uHot.z - 1.15, uHot.z - 0.35, d + 0.6 * (fn(vWp * 2.2) - 0.5));
              vec3 rk = mix(vec3(0.055, 0.045, 0.045), vec3(0.17, 0.12, 0.10), fn(vWp * 5.0)); diffuseColor.rgb = mix(diffuseColor.rgb, rk, rock);
              float a = atan(vWp.x - uHot.x, vWp.y - uHot.y); float seam = abs(fn(vec2(a * 2.6, d * 0.9 + 3.0)) - 0.5) + abs(fn(vec2(a * 6.0, d * 2.2)) - 0.5) * 0.25;
              float flow = smoothstep(0.075, 0.0, seam) * rock * smoothstep(0.55, 0.9, d); lava = vec3(2.6, 0.55, 0.06) * flow * (0.55 + 0.45 * sin(d * 5.0 + uTime * 2.2)); 
              lava += vec3(1.3, 0.3, 0.03) * smoothstep(0.95, 0.4, d) * 0.55; } }`,
        )
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += lava;");
  };
  const felt = mesh(feltGeometry(hole, hole.felt ?? hole.outlines), feltMat, undefined, group);
  felt.castShadow = false;

  // ---- borders
  const sideMat = look.borderSide === "wood" ? new THREE.MeshStandardMaterial({ ...(wood ?? {}), color: look.border, roughness: 0.7 }) : look.borderSide === "stone" ? std(look.border, 0.85, { map: stone }) : std(look.border, 0.42);
  if (look.second) {
    // two colours of paint, in stretches
    const second = new THREE.Color(look.second);
    sideMat.onBeforeCompile = (s) => {
      s.uniforms.uSecond = { value: second };
      s.vertexShader = "varying vec2 vBu;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvBu = uv;");
      s.fragmentShader = "uniform vec3 uSecond; varying vec2 vBu;\n" + s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n { float k = abs(fract(vBu.x / 1.6) - 0.5) * 4.0 - 1.0; diffuseColor.rgb = mix(diffuseColor.rgb, uSecond, smoothstep(-0.02, 0.02, k)); }");
    };
  }
  for (const ring of hole.outlines) mesh(borderGeometry(hole, ring), sideMat, undefined, group);

  // ---- the cup and its flag
  const cy = hole.height(hole.cup[0], hole.cup[1], 0);
  const cup = new THREE.Group();
  cup.position.set(hole.cup[0], cy, hole.cup[1]);
  group.add(cup);
  mesh(new THREE.CylinderGeometry(CUP_R, CUP_R, 0.11, 40, 1, true), std(0xd8d4c8, 0.5, { side: THREE.BackSide }), [0, -0.055, 0], cup, false);
  const bottom = mesh(new THREE.CircleGeometry(CUP_R, 40), std(0x101512, 0.9), [0, -0.105, 0], cup, false);
  bottom.rotation.x = -Math.PI / 2;
  const rim = mesh(new THREE.TorusGeometry(CUP_R + 0.014, 0.018, 10, 48), std(0xffd66b, 0.22, { metalness: 0.78 }), [0, 0.006, 0], cup, false);
  rim.rotation.x = Math.PI / 2;
  const cupRingMat = new THREE.MeshBasicMaterial({ color: 0xffe494, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
  const cupRing = mesh(new THREE.RingGeometry(CUP_R + 0.045, CUP_R + 0.095, 48), cupRingMat, [0, 0.01, 0], cup, false);
  cupRing.rotation.x = -Math.PI / 2;
  ticks.push((_c, t) => {
    const p = 0.5 + 0.5 * Math.sin(t * 2.8);
    cupRing.scale.setScalar(1 + p * 0.14);
    cupRingMat.opacity = 0.22 + (1 - p) * 0.24;
  });
  const flag = new THREE.Group();
  cup.add(flag);
  mesh(cyl(0.022, 0.026, 2.1, 12), std(0xfaf6ea, 0.35), [0, 0.98, 0], flag);
  mesh(new THREE.SphereGeometry(0.05, 16, 12), std(0xffc93f, 0.25, { metalness: 0.6 }), [0, 2.06, 0], flag);
  const clothTex = canvasTexture(256, 160, (c) => {
    c.fillStyle = "#e2352b";
    c.fillRect(0, 0, 256, 160);
    c.fillStyle = "#fff8e6";
    c.font = "900 128px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(String(number), 128, 86);
  });
  const clothGeo = new THREE.PlaneGeometry(0.86, 0.54, 16, 6);
  clothGeo.translate(0.45, 0, 0);
  mesh(clothGeo, std(0xffffff, 0.7, { map: clothTex, side: THREE.DoubleSide }), [0, 1.74, 0], flag);
  const cp = clothGeo.getAttribute("position");
  ticks.push((_c, t) => {
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i);
      cp.setZ(i, Math.sin(x * 7 - t * 5) * 0.07 * x + Math.sin(x * 3.2 - t * 2.6 + cp.getY(i)) * 0.05 * x);
    }
    cp.needsUpdate = true;
    clothGeo.computeVertexNormals();
  });

  // ---- the tee: a rubber mat with a white line
  const matTex = canvasTexture(256, 256, (c) => {
    c.fillStyle = "#1b2420";
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = "rgba(255,255,255,0.85)";
    c.lineWidth = 8;
    c.strokeRect(14, 14, 228, 228);
    c.beginPath();
    c.arc(128, 128, 26, 0, TAU);
    c.stroke();
  });
  const tee = mesh(new THREE.PlaneGeometry(1.3, 1.3), std(sunny ? 0x8e9a92 : 0xffffff, sunny ? 0.95 : 0.8, { map: matTex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), [0, hole.height(0, 0, 0) + 0.006, 0], group, false);
  tee.rotation.x = -Math.PI / 2;
  tee.receiveShadow = true;

  // ---- sand, arrows, bumpers: the same on every hole that has them
  for (const ring of hole.sand) {
    const m = mesh(feltGeometry(hole, [ring], 0.008), std(0xe9cf94, 0.98), undefined, group, false);
    m.receiveShadow = true;
  }
  for (const p of hole.pads) {
    const w = p.x1 - p.x0;
    const d = p.z1 - p.z0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 vUv; uniform float uTime;
        void main() { float y = vUv.y * 3.0 - abs(vUv.x - 0.5) * 1.5 - uTime * 1.6; float a = smoothstep(0.42, 0.48, fract(y)) * smoothstep(1.0, 0.94, fract(y));
          float e = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x) * smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.95, vUv.y);
          vec3 c = mix(vec3(0.09, 0.11, 0.13), vec3(1.18, 0.74, 0.14), a * e); gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const m = mesh(new THREE.PlaneGeometry(w, d), mat, [(p.x0 + p.x1) / 2, 0.012, (p.z0 + p.z1) / 2], group, false);
    m.rotation.x = -Math.PI / 2;
  }
  if (hole.id === "pinball") {
    const caps = [0xff3b52, 0x25c8ff, 0xffc62e, 0x4be36a];
    hole.bumpers.forEach((b, i) => {
      const g = new THREE.Group();
      g.position.set(b.x, hole.height(b.x, b.z, 0), b.z);
      group.add(g);
      if (b.kick === 0) {
        mesh(cyl(b.r, b.r, 0.42, 24), std(0xffc62e, 0.35), [0, 0.21, 0], g);
        const m = std(0xffffff, 0.3, { emissive: 0xfff0c0, emissiveIntensity: 0.8 });
        mesh(new THREE.SphereGeometry(b.r * 0.95, 20, 12), m, [0, 0.44, 0], g);
        lamps[i] = { mat: m, hot: 0 };
        return;
      }
      const col = caps[i % caps.length];
      mesh(cyl(b.r * 0.98, b.r, 0.3, 40), std(0xf8f3e6, 0.4), [0, 0.15, 0], g);
      mesh(new THREE.TorusGeometry(b.r * 0.99, 0.045, 12, 48), std(0x16161c, 0.6), [0, 0.13, 0], g).rotation.x = Math.PI / 2;
      const m = std(col, 0.22, { emissive: col, emissiveIntensity: 0.55 });
      const cap = mesh(new THREE.SphereGeometry(b.r * 1.12, 40, 16, 0, TAU, 0, Math.PI / 2), m, [0, 0.33, 0], g);
      cap.scale.y = 0.42;
      mesh(new THREE.TorusGeometry(b.r * 1.1, 0.03, 10, 48), std(0xffe7a8, 0.2, { metalness: 0.8 }), [0, 0.33, 0], g).rotation.x = Math.PI / 2;
      const star = new THREE.Shape();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 ? 0.11 : 0.25;
        const a = (k / 10) * TAU;
        if (k === 0) star.moveTo(Math.sin(a) * r, Math.cos(a) * r);
        else star.lineTo(Math.sin(a) * r, Math.cos(a) * r);
      }
      mesh(new THREE.ShapeGeometry(star), glow(0xfff6d8, 1.4), [0, 0.575, 0], g, false).rotation.x = -Math.PI / 2;
      lamps[i] = { mat: m, hot: 0 };
      ticks.push(() => g.scale.setScalar(1 + 0.1 * (lamps[i]?.hot ?? 0)));
    });
  }

  // ---- each hole's own piece
  if (hole.id === "windmill") {
    const mill = new THREE.Group();
    group.add(mill);
    const red = new THREE.MeshStandardMaterial({ ...(falu ?? {}), color: falu ? 0xffffff : 0xa32a20, roughness: 0.8 });
    const front = new THREE.Shape();
    front.moveTo(-1.42, 0);
    front.lineTo(-0.55, 0);
    front.lineTo(-0.55, 0.5);
    front.absarc(0, 0.5, 0.55, Math.PI, 0, true);
    front.lineTo(0.55, 0);
    front.lineTo(1.42, 0);
    front.lineTo(1.42, 1.5);
    front.lineTo(-1.42, 1.5);
    const base = new THREE.ExtrudeGeometry(front, { depth: 1.8, bevelEnabled: false, curveSegments: 20 });
    mesh(base, std(0xffffff, 0.85, { map: stone }), [0, -0.02, -8.5], mill);
    const arch = mesh(new THREE.TorusGeometry(0.6, 0.06, 10, 32, Math.PI), white, [0, 0.5, -6.68], mill);
    arch.castShadow = false;
    for (const x of [-0.6, 0.6]) mesh(box(0.12, 0.52, 0.1), white, [x, 0.25, -6.68], mill);
    mesh(cyl(1.55, 1.62, 0.12, 8), white, [0, 1.54, -7.6], mill).rotation.y = Math.PI / 8;
    const body = mesh(cyl(0.72, 1.3, 2.15, 8), red, [0, 2.65, -7.6], mill);
    body.rotation.y = Math.PI / 8;
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i / 8) * TAU + Math.PI / 8;
      const rib = mesh(box(0.07, 2.2, 0.07), white, [Math.sin(a) * 1.01, 2.65, -7.6 + Math.cos(a) * 1.01], mill);
      rib.rotation.set(0, a, 0);
      rib.rotateX(-0.265);
    }
    for (const [y, r] of [[2.3, 1.17], [3.2, 0.78]]) {
      mesh(box(0.42, 0.5, 0.07), white, [0, y, -7.6 + r], mill).rotation.x = -0.25;
      mesh(box(0.31, 0.39, 0.08), glow(0xffc772, 1.25), [0, y, -7.6 + r + 0.004], mill, false).rotation.x = -0.25;
    }
    const cap = mesh(new THREE.SphereGeometry(0.86, 28, 14, 0, TAU, 0, Math.PI / 2), std(0x3c3a3a, 0.6), [0, 3.7, -7.6], mill);
    cap.scale.y = 1.05;
    mesh(new THREE.SphereGeometry(0.08, 12, 10), std(0xffc93f, 0.3, { metalness: 0.6 }), [0, 4.65, -7.6], mill);
    const axle = mesh(cyl(0.09, 0.09, MILL.z + 7.6, 14), std(0x5a4632, 0.7), [0, MILL.hub, (MILL.z - 7.6) / 2], mill);
    axle.name = "mill-axle";
    axle.rotation.x = Math.PI / 2;
    const sails = new THREE.Group();
    sails.name = "mill-sails";
    sails.position.set(0, MILL.hub, MILL.z);
    mill.add(sails);
    mesh(cyl(0.17, 0.17, 0.22, 20), std(0x5a4632, 0.6), [0, 0, 0], sails).rotation.x = Math.PI / 2;
    const canvas = std(0xfdf6e3, 0.85, { side: THREE.DoubleSide });
    const spar = std(0x7a5534, 0.75);
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Group();
      s.rotation.z = (i * TAU) / 4;
      sails.add(s);
      const bars = [box(0.07, MILL.sail, 0.07).translate(0, -MILL.sail / 2, 0)];
      for (let k = 0; k < 7; k++) bars.push(box(0.46, 0.028, 0.03).translate(0.2, -0.55 - k * 0.3, 0.01));
      bars.push(box(0.03, 1.86, 0.03).translate(0.42, -1.45, 0.01));
      mesh(merge(bars), spar, undefined, s);
      mesh(box(0.36, 1.8, 0.012), canvas, [0.22, -1.45, -0.012], s);
    }
    ticks.push((c) => (sails.rotation.z = millAngle(c)));
    screens.push({ group: mill, box: new THREE.Box3(new THREE.Vector3(-1.5, 0, -8.6), new THREE.Vector3(1.5, 5, -6.3)) });
  }

  if (hole.id === "hills") {
    const horse = dalaHorse(4.6, dalaTexture("#d8341f"));
    horse.position.set(0.9, 0.12, -14.2);
    horse.rotation.y = 0.12;
    group.add(horse);
    mesh(cyl(2.7, 2.85, 0.24, 48), std(0xffffff, 0.8, { map: stone }), [0.9, GROUND_Y + 0.12, -14.2], group);
    open.push([[-2.4, -16], [4, -16], [4, -11.8], [-2.4, -11.8]]);
    const small = dalaHorse(1.5, dalaTexture("#2467b3"));
    small.position.set(9.6, GROUND_Y, -8);
    small.rotation.y = 2.5;
    group.add(small);
    open.push([[8.6, -9], [10.8, -9], [10.8, -7], [8.6, -7]]);
  }

  if (hole.id === "loop" && hole.loop) {
    const l = hole.loop;
    const lane = 0.34;
    const N = 96;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const rails: THREE.Vector3[][] = [[], []];
    const lift = 0.05;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * TAU;
      const [x, y, z] = loopPoint(l, a);
      // (the track lies outside the ball's way by the ball's own size)
      const ny = Math.cos(a);
      const nz = Math.sin(a);
      for (const s of [-1, 1]) {
        pos.push(x + s * lane, y + 0.012, z);
        uv.push(s < 0 ? 0 : 1, i / 6);
        rails[s < 0 ? 0 : 1].push(new THREE.Vector3(x + s * (lane + 0.03), y + ny * lift * 1.6, z + nz * lift * 1.6));
      }
      if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const track = canvasTexture(128, 128, (c) => {
      c.fillStyle = "#e23c2e";
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = "#fff5e2";
      c.fillRect(0, 0, 128, 40);
      c.fillStyle = "rgba(0,0,0,0.12)";
      c.fillRect(60, 0, 8, 128);
    });
    const loopGroup = new THREE.Group();
    group.add(loopGroup);
    mesh(g, std(0xffffff, 0.35, { map: track, side: THREE.DoubleSide }), undefined, loopGroup);
    const steel = std(0xf3f5f8, 0.22, { metalness: 0.75 });
    for (const r of rails) mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(r), 120, 0.035, 8), steel, undefined, loopGroup);
    for (const side of [-1, 1]) {
      for (const dz of [-0.75, 0.75]) {
        const x = l.x + l.shift / 2 + side * 0.98;
        const post = mesh(cyl(0.05, 0.06, 2.7, 12), steel, [x, 1.2, l.z - 0.25 + dz], loopGroup);
        post.rotation.x = -dz * 0.24;
      }
    }
    const top = mesh(box(2.5, 0.42, 0.08), glow(0x20140a, 1), [l.x + l.shift / 2, 2.86, l.z + 0.2], loopGroup, false);
    top.castShadow = true;
    const sign = canvasTexture(1024, 172, (c) => {
      c.fillStyle = "#2a1208";
      c.fillRect(0, 0, 1024, 172);
      c.font = "900 136px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = "#ffd24a";
      c.fillText("\u2605 LOOP \u2605", 512, 94);
    });
    mesh(new THREE.PlaneGeometry(2.44, 0.38), new THREE.MeshBasicMaterial({ map: sign, color: new THREE.Color(1.5, 1.4, 1.2) }), [l.x + l.shift / 2, 2.86, l.z + 0.245], loopGroup, false);
    const red = std(0xe23c2e, 0.45);
    for (const ring of hole.islands) mesh(blockGeometry(ring, 0, 0.3), red, undefined, group);
    screens.push({ group: loopGroup, box: new THREE.Box3(new THREE.Vector3(-1.2, 0, -7.6), new THREE.Vector3(2, 3.2, -4.6)) });
  }

  if (hole.id === "pinball") {
    const back = new THREE.Group();
    group.add(back);
    const art = canvasTexture(1024, 420, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 420);
      g.addColorStop(0, "#1a0f4d");
      g.addColorStop(1, "#a3218c");
      c.fillStyle = g;
      c.fillRect(0, 0, 1024, 420);
      c.save();
      c.translate(512, 420);
      for (let i = 0; i < 24; i++) {
        c.rotate(Math.PI / 12);
        c.fillStyle = "rgba(255,196,60,0.16)";
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(-44, -900);
        c.lineTo(44, -900);
        c.fill();
      }
      c.restore();
      c.font = "900 190px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 26;
      c.strokeStyle = "#2a0b52";
      c.lineJoin = "round";
      c.strokeText("PINBALL", 512, 220);
      c.fillStyle = "#ffd84a";
      c.fillText("PINBALL", 512, 220);
    });
    mesh(box(5, 2.1, 0.3), std(0xf2b632, 0.4), [0, 2.32, -16.7], back);
    mesh(new THREE.PlaneGeometry(4.76, 1.88), new THREE.MeshBasicMaterial({ map: art, color: new THREE.Color(1.1, 1.1, 1.1) }), [0, 2.32, -16.54], back, false);
    for (const x of [-2.1, 2.1]) mesh(box(0.22, 2.2, 0.22), std(0x7d2bd0, 0.4), [x, 0.7, -16.7], back);
    const bulbs: THREE.MeshBasicMaterial[] = [glow(0xffd070, 1.85), glow(0xffd070, 0.45)];
    for (let i = 0; i < 34; i++) {
      const u = i / 34;
      const per = 14.2 * u;
      const [x, y] = per < 5 ? [-2.5 + per, 3.37] : per < 7.1 ? [2.5, 3.37 - (per - 5)] : per < 12.1 ? [2.5 - (per - 7.1), 1.27] : [-2.5, 1.27 + (per - 12.1)];
      mesh(new THREE.SphereGeometry(0.06, 10, 8), bulbs[i % 2], [x, y, -16.52], back, false);
    }
    ticks.push((_c, t) => {
      const on = Math.sin(t * 5) > 0 ? 1 : 0;
      bulbs[0].color.setRGB(2.4, 1.6, 0.6).multiplyScalar(on ? 1 : 0.25);
      bulbs[1].color.setRGB(2.4, 1.6, 0.6).multiplyScalar(on ? 0.25 : 1);
    });
    open.push([[-3, -17.4], [3, -17.4], [3, -15.8], [-3, -15.8]]);
  }

  if (hole.id === "castle") {
    const grey = std(0xffffff, 0.85, { map: stone });
    const moat = [...wavyBand(-7, 7, BRIDGE.from + 0.02, BRIDGE.to - 0.02, 0.5)];
    pond(moat, water, group, inLane);
    open.push(moat);
    // the banks where the lane ends at the water
    for (const [z, s] of [[BRIDGE.from, 1], [BRIDGE.to, -1]]) mesh(box(3, 0.3, 0.06), grey, [0, -0.156, z + s * 0.03], group);
    const wall = new THREE.Group();
    group.add(wall);
    const front = new THREE.Shape();
    front.moveTo(-2.2, 0);
    front.lineTo(-0.85, 0);
    front.lineTo(-0.85, 0.75);
    front.absarc(0, 0.75, 0.85, Math.PI, 0, true);
    front.lineTo(0.85, 0);
    front.lineTo(2.2, 0);
    front.lineTo(2.2, 2.1);
    for (let i = 0; i < 11; i++) {
      const x = 2.2 - (i * 4.4) / 11;
      const y = i % 2 ? 2.1 : 2.4;
      front.lineTo(x, y);
      front.lineTo(x - 4.4 / 11, y);
    }
    const gate = new THREE.ExtrudeGeometry(front, { depth: 0.9, bevelEnabled: false, curveSegments: 20 });
    const guv = gate.getAttribute("uv");
    for (let i = 0; i < guv.count; i++) guv.setXY(i, guv.getX(i) * 0.5, guv.getY(i) * 0.5);
    mesh(gate, grey, [0, 0, -9.75], wall);
    const roof = std(0x2f5fa6, 0.5);
    const lampsRG: THREE.MeshBasicMaterial[] = [];
    for (const x of [-2.15, 2.15]) {
      mesh(cyl(0.68, 0.76, 3.3, 28), grey, [x, 1.5, -9.3], wall);
      const crown = mesh(cyl(0.82, 0.74, 0.4, 28), grey, [x, 3.2, -9.3], wall);
      crown.castShadow = true;
      mesh(new THREE.ConeGeometry(0.92, 1.5, 32), roof, [x, 4.12, -9.3], wall);
      mesh(cyl(0.02, 0.02, 0.8, 6), white, [x, 5.15, -9.3], wall);
      const pennant = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.6, 0.14), new THREE.Vector2(0, 0.28)]);
      const p = mesh(new THREE.ShapeGeometry(pennant), std(0xffc93f, 0.7, { side: THREE.DoubleSide }), [x, 5.2, -9.3], wall);
      ticks.push((_c, t) => (p.rotation.y = 0.35 * Math.sin(t * 2 + x)));
      mesh(box(0.18, 0.55, 0.1), glow(0xffbf66, 1.2), [x, 2.1, -8.57], wall, false);
      // go and wait
      const lm = glow(0x40ff6a, 2);
      lampsRG.push(lm);
      mesh(cyl(0.05, 0.06, 1.1, 10), std(0x2b2f36, 0.5), [x * 0.8, 0.45, -5.6], group);
      mesh(new THREE.SphereGeometry(0.17, 20, 14), lm, [x * 0.8, 1.12, -5.6], group, false);
    }
    const bridge = new THREE.Group();
    bridge.position.set(0, 0, BRIDGE.to);
    group.add(bridge);
    const planks: THREE.BufferGeometry[] = [];
    const long = BRIDGE.from - BRIDGE.to;
    for (let i = 0; i < 12; i++) planks.push(box(BRIDGE.half * 2, 0.07, long / 12 - 0.02).translate(0, -0.036, (long * (i + 0.5)) / 12));
    for (const x of [-1, 1]) planks.push(box(0.09, 0.12, long).translate(x * (BRIDGE.half - 0.06), 0.0, long / 2));
    mesh(merge(planks), new THREE.MeshStandardMaterial({ ...(wood ?? {}), color: 0xc48a52, roughness: 0.75 }), undefined, bridge);
    const chainMat = new THREE.LineBasicMaterial({ color: 0x26262a });
    const chains = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3)), chainMat);
    chains.frustumCulled = false;
    group.add(chains);
    ticks.push((c) => {
      const u = bridgeUp(c);
      bridge.rotation.x = -u * 1.35;
      const [y, z] = [Math.sin(u * 1.35) * long, BRIDGE.to + Math.cos(u * 1.35) * long];
      const cp2 = chains.geometry.getAttribute("position");
      [-1, 1].forEach((s, i) => {
        cp2.setXYZ(i * 2, s * 0.8, y, z);
        cp2.setXYZ(i * 2 + 1, s * 0.8, 1.75, -8.84);
      });
      cp2.needsUpdate = true;
      // (amber just before it rises: too late to start)
      const left = BRIDGE.down - (((c % BRIDGE.period) + BRIDGE.period) % BRIDGE.period);
      for (const l of lampsRG) l.color.setHex(left > 1.6 ? 0x35ff62 : left > 0 ? 0xffb020 : 0xff3020).multiplyScalar(2.2);
    });
    // the well in the yard
    const w = hole.bumpers[0];
    mesh(cyl(w.r, w.r, 0.5, 28), grey, [w.x, 0.25, w.z], group);
    mesh(cyl(w.r * 0.74, w.r * 0.74, 0.02, 24), water, [w.x, 0.505, w.z], group, false);
    for (const x of [-0.45, 0.45]) mesh(box(0.08, 1.1, 0.08), std(0x7a5534, 0.75), [w.x + x, 0.95, w.z], group);
    const wr = mesh(new THREE.ConeGeometry(0.86, 0.5, 4), roof, [w.x, 1.7, w.z], group);
    wr.rotation.y = Math.PI / 4;
    screens.push({ group: wall, box: new THREE.Box3(new THREE.Vector3(-2.9, 0, -10), new THREE.Vector3(2.9, 5, -8.4)) });
    open.push([[-3.4, -10.4], [3.4, -10.4], [3.4, -8.2], [-3.4, -8.2]]);
  }

  if (hole.id === "lighthouse") {
    const sea: P[] = wavyBand(-15, 15, -7.55, -11.3, 0.8);
    pond(sea, water, group, inLane);
    open.push(sea);
    const tower = new THREE.Group();
    tower.position.set(-5.6, 0, -9.4);
    group.add(tower);
    stones(Array.from({ length: 26 }, (_, i): P => [-5.6 + Math.sin(i * 2.4) * (0.35 + i * 0.055), -9.4 + Math.cos(i * 2.4) * (0.35 + i * 0.055)]), group, 0.52, 0x8d8780);
    const bands = 5;
    for (let i = 0; i < bands; i++) {
      const [r0, r1] = [0.88 - (i / bands) * 0.36, 0.88 - ((i + 1) / bands) * 0.36];
      mesh(cyl(r1, r0, 0.72, 36), std(i % 2 ? 0xfaf6ea : 0xd8342a, 0.45), [0, 0.48 + i * 0.72, 0], tower);
    }
    mesh(cyl(0.74, 0.56, 0.14, 36), std(0x26282e, 0.5), [0, 3.82, 0], tower);
    mesh(new THREE.TorusGeometry(0.7, 0.02, 6, 40), std(0x26282e, 0.4), [0, 4.08, 0], tower).rotation.x = Math.PI / 2;
    mesh(cyl(0.34, 0.34, 0.54, 24), glow(0xffe2a0, 2.2), [0, 4.16, 0], tower, false);
    mesh(new THREE.ConeGeometry(0.5, 0.46, 28), std(0xd8342a, 0.45), [0, 4.66, 0], tower);
    const beam = new THREE.Group();
    beam.position.y = 4.18;
    tower.add(beam);
    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: "varying float vD; void main() { vD = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying float vD; void main() { gl_FragColor = vec4(vec3(1.0, 0.82, 0.5) * 0.16 * pow(vD, 2.2), 1.0); }",
    });
    for (const s of [0, Math.PI]) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 1.3, 11, 24, 1, true), beamMat);
      cone.geometry.translate(0, -5.5, 0);
      cone.rotation.set(Math.PI / 2 - 0.05, 0, 0);
      const arm = new THREE.Group();
      arm.rotation.y = s;
      arm.add(cone);
      beam.add(arm);
    }
    ticks.push((_c, t) => (beam.rotation.y = t * 0.6));
    // three glass pipes over the water
    const tints = [0x59c7ff, 0xffd24a, 0x7fe39a];
    hole.pipes.forEach((p, i) => {
      const pts = p.path.map((q) => new THREE.Vector3(q[0], q[1] + 0.17, q[2]));
      const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.2);
      const glass = std(tints[i], 0.08, { transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.8 });
      mesh(new THREE.TubeGeometry(curve, 90, 0.25, 22), glass, undefined, group, false);
      const ringMat = std(tints[i], 0.3);
      for (let k = 0; k <= 6; k++) {
        const u = k / 6;
        const at = curve.getPointAt(u);
        const r = mesh(new THREE.TorusGeometry(0.262, k === 0 || k === 6 ? 0.05 : 0.022, 10, 32), ringMat, [at.x, at.y, at.z], group);
        r.lookAt(at.clone().add(curve.getTangentAt(u)));
        if (k > 1 && k < 5) mesh(cyl(0.035, 0.04, at.y + 0.1, 8), white, [at.x, (at.y - 0.28 - 0.1) / 2, at.z], group);
      }
    });
    // the buoy in front of the middle one
    const buoy = new THREE.Group();
    group.add(buoy);
    mesh(cyl(0.2, 0.2, 0.1, 24), std(0xd8342a, 0.4), [0, 0.09, 0], buoy);
    mesh(cyl(0.11, 0.19, 0.3, 24), std(0xfaf6ea, 0.4), [0, 0.29, 0], buoy);
    mesh(cyl(0.09, 0.11, 0.14, 24), std(0xd8342a, 0.4), [0, 0.51, 0], buoy);
    mesh(new THREE.SphereGeometry(0.075, 14, 10), glow(0xffd27a, 2), [0, 0.62, 0], buoy, false);
    mesh(box(2.1, 0.02, 0.07), std(0x15463a, 0.7), [0, 0.012, -6.2], group, false);
    ticks.push((c) => {
      buoy.position.set(buoyX(c), 0, -6.2);
      buoy.rotation.z = -0.22 * Math.cos(c * 1.5);
    });
    // sculpted coastal granite boulders with pebble/moss collars on the felt
    const rockMat = std(0x9a948a, 0.88, { map: stone });
    const collarMat = std(0x526b42, 0.92);
    for (const [bi, b] of hole.bumpers.entries()) {
      const rg = new THREE.Group();
      rg.position.set(b.x, 0, b.z);
      group.add(rg);
      const rGeo = new THREE.SphereGeometry(b.r * 0.96, 24, 18);
      const rp = rGeo.getAttribute("position");
      for (let i = 0; i < rp.count; i++) {
        const vx = rp.getX(i), vy = rp.getY(i), vz = rp.getZ(i);
        const n = 0.88 + 0.16 * Math.sin(vx * 7 + bi * 2) * Math.cos(vz * 6 - vy * 5) + 0.07 * Math.sin(vy * 11 + vx * 9);
        rp.setXYZ(i, vx * n, Math.max(-0.04, vy * n * 0.62), vz * n);
      }
      rGeo.computeVertexNormals();
      mesh(rGeo, rockMat, [0, 0.02, 0], rg);
      const col = mesh(new THREE.TorusGeometry(b.r * 0.88, 0.045, 8, 28), collarMat, [0, 0.015, 0], rg, false);
      col.rotation.x = Math.PI / 2;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + bi;
        mesh(new THREE.DodecahedronGeometry(0.08 + (k % 2) * 0.03, 1), rockMat, [Math.cos(a) * b.r * 0.84, 0.04, Math.sin(a) * b.r * 0.84], rg);
      }
    }
  }

  if (hole.id === "volcano") {
    const light = new THREE.PointLight(0xff6a1c, 9, 7, 1.6);
    light.position.set(VOLCANO.x, VOLCANO.high + 0.7, VOLCANO.z);
    group.add(light);
    const smokeTex = getSmokePuffTexture();
    const puffs: { s: THREE.Sprite; m: THREE.SpriteMaterial; at: number }[] = [];
    for (let i = 0; i < 9; i++) {
      const m = new THREE.SpriteMaterial({ map: smokeTex, color: 0x8a7c74, transparent: true, opacity: 0, depthWrite: false });
      const s = new THREE.Sprite(m);
      group.add(s);
      puffs.push({ s, m, at: i / 9 });
    }
    let fury = 0;
    onCheer.push(() => (fury = 1));
    ticks.push((_c, t, dt) => {
      fury = Math.max(0, fury - dt * 0.4);
      light.intensity = 8 + 2 * Math.sin(t * 7) + 2 * Math.sin(t * 11.3) + fury * 70;
      for (const p of puffs) {
        const u = (t * 0.13 + p.at) % 1;
        p.s.position.set(VOLCANO.x + Math.sin(p.at * 30 + t * 0.4) * 0.3 + u * 1.1, VOLCANO.high + 0.5 + u * 3.6, VOLCANO.z - 0.2);
        p.s.scale.setScalar(0.5 + u * 2);
        p.m.opacity = 0.2 * Math.sin(Math.PI * u) * (1 + fury * 2);
        p.m.color.setHex(0x8a7c74).lerp(new THREE.Color(0xff7a2a), Math.max(0, 0.6 - u * 2) + fury * 0.5);
      }
    });
    // volcanic basalt crater rim + rising glowing ember particles
    const rimMat = std(0x3a3230, 0.9, { map: stone });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      const dist = 0.62 + (i % 3) * 0.07;
      const rx = VOLCANO.x + Math.sin(a) * dist;
      const rz = VOLCANO.z + Math.cos(a) * dist;
      const ry = hole.height(rx, rz, 0);
      const cr = mesh(new THREE.DodecahedronGeometry(0.09 + (i % 2) * 0.03, 1), rimMat, [rx, ry + 0.02, rz], group);
      cr.scale.set(1.3, 0.65, 1.1);
      cr.rotation.y = a;
    }
    const EMBER_N = 24;
    const emberGeo = new THREE.BufferGeometry();
    const emberPos = new Float32Array(EMBER_N * 3);
    emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
    const emberMat = new THREE.PointsMaterial({
      map: glowMap,
      color: 0xff8c2b,
      size: 0.16,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const embers = new THREE.Points(emberGeo, emberMat);
    embers.frustumCulled = false;
    group.add(embers);
    ticks.push((_c, t) => {
      const ep = emberGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < EMBER_N; i++) {
        const u = (t * (0.34 + (i % 5) * 0.05) + i / EMBER_N) % 1;
        const ang = i * 2.399 + t * 0.8;
        const rad = 0.18 + u * (0.55 + fury * 0.6);
        ep.setXYZ(i, VOLCANO.x + Math.cos(ang) * rad, VOLCANO.high + 0.08 + u * (2.2 + fury * 1.8), VOLCANO.z + Math.sin(ang) * rad);
      }
      ep.needsUpdate = true;
      emberMat.size = 0.16 + fury * 0.14;
    });
    const ringStones: P[] = Array.from({ length: 44 }, (_, i): P => [Math.sin((i / 44) * TAU) * (4.95 + 0.2 * Math.sin(i * 5)), VOLCANO.z + Math.cos((i / 44) * TAU) * (4.95 + 0.2 * Math.sin(i * 5))]).filter((p): boolean => !(p[1] > VOLCANO.z + 3.5 && Math.abs(p[0]) < 1.9)) as P[];
    stones(ringStones, group, 0.34, 0x5a504c);
  }

  if (hole.id === "carousel") {
    const hub = new THREE.Group();
    hub.position.set(CAROUSEL.x, 0, CAROUSEL.z);
    group.add(hub);
    mesh(cyl(0.6, 0.6, 0.34, 40), std(0xfff3dc, 0.4), [0, 0.17, 0], hub);
    const crown = new THREE.Group();
    hub.add(crown);
    mesh(cyl(0.16, 0.2, 2.2, 24), std(0xf2b632, 0.25, { metalness: 0.7 }), [0, 1.2, 0], crown);
    const spin = new THREE.Group();
    hub.add(spin);
    const stripes = bannerTexture("#c8324a", "#fff3dc", 16);
    const roof = mesh(new THREE.ConeGeometry(1.5, 0.75, 48, 1), std(0xffffff, 0.6, { map: stripes }), [0, 2.65, 0], crown);
    roof.castShadow = true;
    mesh(cyl(1.5, 1.5, 0.2, 48), std(0xf2b632, 0.35), [0, 2.24, 0], crown);
    mesh(new THREE.SphereGeometry(0.13, 18, 12), std(0xf2b632, 0.2, { metalness: 0.8 }), [0, 3.1, 0], crown);
    for (let i = 0; i < 16; i++) mesh(new THREE.SphereGeometry(0.055, 10, 8), glow(0xffd58a, 2.4), [Math.sin((i / 16) * TAU) * 1.52, 2.24, Math.cos((i / 16) * TAU) * 1.52], crown, false);
    const coats = ["#d8341f", "#2467b3", "#efe6cf", "#23232a"];
    const brass = std(0xf2b632, 0.25, { metalness: 0.7 });
    const horses: THREE.Object3D[] = [];
    for (let i = 0; i < CAROUSEL.arms; i++) {
      const arm = new THREE.Group();
      arm.rotation.y = (i * TAU) / CAROUSEL.arms;
      spin.add(arm);
      const bar = mesh(new THREE.CapsuleGeometry(0.1, CAROUSEL.outer - CAROUSEL.inner, 8, 16), brass, [0, 0.13, (CAROUSEL.inner + CAROUSEL.outer) / 2], arm);
      bar.rotation.x = Math.PI / 2;
      const h = dalaHorse(0.95, dalaTexture(coats[i]));
      h.position.set(0, 0.24, 2.3);
      arm.add(h);
      horses.push(h);
      mesh(cyl(0.02, 0.02, 1.3, 8), brass, [0, 0.8, 2.3], arm);
    }
    ticks.push((c, t) => {
      spin.rotation.y = crown.rotation.y = carouselAngle(c);
      horses.forEach((h, i) => (h.position.y = 0.3 + 0.07 * Math.sin(t * 2.4 + i * 1.6)));
    });
    screens.push({ group: crown, box: new THREE.Box3(new THREE.Vector3(-1.5, 0, CAROUSEL.z - 1.5), new THREE.Vector3(1.5, 3.2, CAROUSEL.z + 1.5)) });
  }

  if (hole.id === "jump") {
    const river = wavyBand(-34, 34, JUMP.lip + 0.05, JUMP.land - 0.05, 1.6);
    pond(river, water, group, inLane);
    open.push(river);
    const plank = new THREE.MeshStandardMaterial({ ...(wood ?? {}), color: 0xc48a52, roughness: 0.75 });
    // the ramp's end, held up on trestles, and the far bank
    mesh(box(2.7, 0.12, 0.08), plank, [0, JUMP.high - 0.065, JUMP.lip + 0.03], group);
    for (const x of [-1.25, -0.4, 0.4, 1.25]) mesh(box(0.11, JUMP.high + 0.2, 0.11), plank, [x, JUMP.high / 2 - 0.16, JUMP.lip + 0.08], group);
    mesh(box(2.7, 0.3, 0.08), std(0xffffff, 0.85, { map: stone }), [0, -0.156, JUMP.land - 0.03], group);
    // a ring to fly through
    const hoop = new THREE.Group();
    hoop.position.set(0, 1.0, -7.1);
    group.add(hoop);
    const cols = [0xff4f5e, 0xffb52e, 0xfff06a, 0x4fdc7a, 0x46b6ff, 0xa86bff];
    const seg = 24;
    const lit: THREE.MeshBasicMaterial[] = cols.map((c) => glow(c, 0.95));
    for (let i = 0; i < seg; i++) {
      const g = new THREE.TorusGeometry(1.28, 0.085, 12, 8, TAU / seg - 0.03);
      g.rotateZ((i / seg) * TAU);
      mesh(g, lit[i % cols.length], undefined, hoop, false);
    }
    ticks.push((_c, t) => {
      hoop.rotation.z = t * 0.5;
      lit.forEach((m, i) => m.color.setHex(cols[i]).multiplyScalar(0.88 + 0.32 * Math.max(0, Math.sin(t * 4 - i))));
    });
    for (const x of [-1.9, 1.9]) mesh(cyl(0.06, 0.07, 2.3, 12), white, [x, 0.95, -7.1], group);
    for (const x of [-1.62, 1.62]) mesh(box(0.6, 0.05, 0.05), white, [x, 1.0, -7.1], group);
  }

  if (sunny) buildSunshine({ hole, look: sunny, group, ticks, screens, open, lamps, dalaHorse: (size, coat) => dalaHorse(size, dalaTexture(coat)) }, number);

  // a warm pool of light at the cup, seen from the tee
  if (glowMap && hole.id !== "volcano") {
    const m = mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: glowMap, color: 0xffe9a0, transparent: true, opacity: sunny ? 0.05 : 0.16, depthWrite: false, blending: THREE.AdditiveBlending }), [hole.cup[0], cy + 0.03, hole.cup[1]], group, false);
    m.rotation.x = -Math.PI / 2;
  }

  return {
    group,
    open,
    screens,
    flag,
    update(clock, t, dt) {
      time.value = t;
      ticks.forEach((f) => f(clock, t, dt));
      for (const l of lamps) {
        if (!l) continue;
        l.hot = Math.max(0, l.hot - dt * 3);
        l.mat.emissiveIntensity = 0.55 + l.hot * 3.4;
      }
    },
    bump(i) {
      if (lamps[i]) lamps[i].hot = 1;
    },
    cheer() {
      onCheer.forEach((f) => f());
    },
    dispose() {
      stone.dispose();
    },
  };
}

