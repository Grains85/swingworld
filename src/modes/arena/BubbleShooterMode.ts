// Bubble Shooter: the golf ball runs in along the tee deck, up the ramp and into the bubble waiting in
// the launcher, which flies up the board (off the side walls if it must) and sticks. Three or more
// of a colour burst, and whatever hung from them falls. The rules are in bubbleBoard.ts, the scenery
// in bubbleStage.ts; this file is the game on screen: bubbles, effects, the HUD, the turn of play.
import * as THREE from "three";
import { L, getLocale, onLocaleChange } from "../../i18n/index";
import { partyAssistance } from "../../core/party";
import { onRoundSetupChange } from "../fantasy/course/roundSetup";
import { getProfileForgiveness, onPlayerProfileChange } from "../../core/playerProfile";
import type { ShotEvent } from "../../core/events";
import { launchFromShot } from "../../physics/launch";
import type { GameMode, ModeContext } from "../types";
import { createGolfBall, disposeObject3D } from "../shared/golfBallMesh";
import {
  COLOR_COUNT,
  COLS,
  COMET_EVERY,
  COMET_RADIUS,
  EMPTY,
  MAX_AIM,
  MAX_ROWS,
  POINTS_CLEAR,
  POINTS_SHOT_LEFT,
  type Cells,
  type Landing,
  type LevelSpec,
  type Point,
  type Popped,
  type Trace,
  angleForAim,
  assistAim,
  blastBubbles,
  buildLevel,
  cellD,
  cellIndex,
  cellX,
  cometDue,
  cometGain,
  countBubbles,
  emptyCells,
  landBubble,
  landingPoints,
  levelStars,
  mulberry32,
  nextColour,
  pointOnTrace,
  rowLen,
  targetsFor,
  traceShot,
} from "./bubbleBoard";
import { GlassPanel, Shards } from "./bubbleFx";
import { BUBBLE_Z, DECK_Y, LAKE_Y, TOP_Y, buildBubbleStage, type BubbleStage } from "./bubbleStage";
import { kidsRoundStarted, kidsResult } from "../../ui/kidsResult";

const FOV = 45;
/** Shot direction (radians) that reaches the board's side wall. */
const AIM_RANGE = 0.26;
const HALF_W = COLS / 2;
/** What the camera frames, top and bottom, at the board. */
const VIEW_TOP = TOP_Y + 1.95;
const VIEW_DECK_NDC = -0.75;
/** The comet is drawn as a seventh colour: white gold. */
const COMET = COLOR_COUNT;
const PALETTE = [0xff2a44, 0xffbb10, 0x2bd444, 0x1b7dff, 0xa24dff, 0xff55c0, 0xffd27a];
const CSS_COLOURS = ["#ff5a6e", "#ffd24a", "#5be676", "#63adff", "#bd86ff", "#ff8fd8", "#ffe9a8"];
const BEST_KEY = "swingworld.bubbleBest";
const MAX_INSTANCES = MAX_ROWS * COLS * 2 + 8;
/** What each level's silhouette is called on its banner (Swedish, English). */
const SHAPE_NAMES: Record<string, [string, string]> = {
  block: ["Fairway", "The Fairway"],
  teeth: ["Ruffen", "The Rough"],
  wedge: ["Wedgen", "The Wedge"],
  towers: ["Tvillingtallarna", "The Twin Pines"],
  lantern: ["Bunkern", "The Bunker"],
  arches: ["Doglegen", "The Dogleg"],
};
/** Where the bubble that comes next waits, beside the launcher. */
const NEXT_X = -2.72;
const NEXT_Y = -0.02;

type Phase = "intro" | "ready" | "roll" | "flight" | "resolve" | "clear" | "over";

type Orb = {
  r: number;
  c: number;
  colour: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  /** seconds since it appeared (negative: still waiting to) */
  age: number;
  flash: number;
  seed: number;
};

type Loose = {
  kind: "pop" | "fall";
  colour: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** times it has struck the pier */
  bounces: number;
  delay: number;
  t: number;
  step: number;
  scale: number;
  /** thrown away from where a comet struck (the splinters go that way) */
  ax: number;
  ay: number;
};

function easeOutBack(t: number): number {
  const c = 1.9;
  const u = Math.min(1, Math.max(0, t)) - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

function iconAtlas(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size * COLOR_COUNT;
  canvas.height = size;
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.fillStyle = "#000";
  c.fillRect(0, 0, canvas.width, size);
  c.fillStyle = "#fff";
  c.strokeStyle = "#fff";
  const at = (i: number, draw: () => void) => {
    c.save();
    c.translate(i * size + size / 2, size / 2);
    draw();
    c.restore();
  };
  // heart
  at(0, () => {
    c.beginPath();
    c.moveTo(0, 40);
    c.bezierCurveTo(-58, 2, -44, -44, -16, -40);
    c.bezierCurveTo(-6, -38, 0, -30, 0, -22);
    c.bezierCurveTo(0, -30, 6, -38, 16, -40);
    c.bezierCurveTo(44, -44, 58, 2, 0, 40);
    c.fill();
  });
  // star
  at(1, () => {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 46 : 20;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r + 3);
    }
    c.closePath();
    c.lineJoin = "round";
    c.lineWidth = 6;
    c.stroke();
    c.fill();
  });
  // clover
  at(2, () => {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      c.beginPath();
      c.arc(Math.cos(a) * 21, Math.sin(a) * 21, 20, 0, Math.PI * 2);
      c.fill();
    }
    c.beginPath();
    c.arc(0, 0, 12, 0, Math.PI * 2);
    c.fill();
  });
  // drop
  at(3, () => {
    c.beginPath();
    c.moveTo(0, -46);
    c.bezierCurveTo(10, -22, 34, -4, 34, 14);
    c.arc(0, 14, 34, 0, Math.PI);
    c.bezierCurveTo(-34, -4, -10, -22, 0, -46);
    c.fill();
  });
  // moon
  at(4, () => {
    c.beginPath();
    c.arc(-4, 0, 40, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = "destination-out";
    c.beginPath();
    c.arc(16, -10, 33, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "#000";
    c.beginPath();
    c.arc(16, -10, 33, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#fff";
  });
  // flower
  at(5, () => {
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      c.beginPath();
      c.arc(Math.cos(a) * 25, Math.sin(a) * 25, 18, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "#000";
    c.beginPath();
    c.arc(0, 0, 11, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#fff";
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function blobTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const c = canvas.getContext("2d");
  if (!c) return null;
  const g = c.createRadialGradient(48, 48, 6, 48, 48, 48);
  g.addColorStop(0, "rgba(0,0,0,0.85)");
  g.addColorStop(0.55, "rgba(0,0,0,0.45)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 96, 96);
  return new THREE.CanvasTexture(canvas);
}

const BUBBLE_VERT = /* glsl */ `
attribute vec3 aColor;
attribute vec4 aMisc;
varying vec3 vN;
varying vec3 vV;
varying vec3 vColor;
varying vec4 vMisc;
void main() {
  vColor = aColor;
  vMisc = aMisc;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

// A bubble of coloured glass with light turning inside it: deep in the middle, an emblem within, the
// northern lights and the two lanterns mirrored in its skin, a rainbow sheen at the rim, a window of
// light on the upper left. The comet (icon below nought) is fire instead of glass.
const BUBBLE_FRAG = /* glsl */ `
#define DIMPLES 2.9
uniform sampler2D uIcons;
uniform float uTime;
uniform float uEnergy;
varying vec3 vN;
varying vec3 vV;
varying vec3 vColor;
varying vec4 vMisc;
float bhash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float bnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bhash(i), bhash(i + vec2(1.0, 0.0)), f.x), mix(bhash(i + vec2(0.0, 1.0)), bhash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Where a point lies in the nearest cell of a honeycomb (cells one apart).
vec2 dimpleCell(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 hc = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - hc.xy * s, p - (hc.zw + 0.5) * s);
  return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
}
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float seed = vMisc.w;
  // a golf ball's dimples: laid out over the face by angle, so they keep their size out to the edge
  float th = acos(clamp(n.z, -1.0, 1.0));
  vec2 dp = dimpleCell(n.xy * (th / max(0.001, sin(th))) * DIMPLES);
  float dd = length(dp) * 2.0;
  float bowl = 1.0 - smoothstep(0.55, 0.92, dd);
  float wall = smoothstep(0.2, 0.62, dd) * (1.0 - smoothstep(0.7, 0.98, dd));
  // (lit from the upper left: the far wall of each bowl catches the light, the near one is in shade)
  float dimple = wall * dot(dp / max(0.001, length(dp)), vec2(0.54, -0.84)) * smoothstep(0.05, 0.5, ndv);
  float comet = step(vMisc.x, -0.5);
  vec3 base = vColor * 0.86;
  vec3 tint = mix(vColor, vec3(1.0), 0.20);
  vec3 deep = pow(vColor, vec3(1.5)) * 0.24;
  vec3 L = normalize(vec3(-0.50, 0.78, 0.62));
  float wrap = dot(n, L) * 0.5 + 0.5;
  vec3 col = mix(deep, base, smoothstep(0.10, 0.90, wrap));
  // liquid light turning slowly inside
  vec2 q = n.xy * 1.7 + vec2(seed * 1.31, seed * 0.77);
  float swirl = bnoise(q * 1.4 + vec2(uTime * 0.22, -uTime * 0.16)) * 0.6 + bnoise(q * 3.1 - vec2(uTime * 0.19, uTime * 0.27)) * 0.4;
  col *= 0.94 + 0.14 * swirl;
  col *= (1.0 + 0.34 * dimple) * (1.0 - 0.07 * bowl);
  // glass: darker towards the edge, where one looks through more of it
  col *= 0.56 + 0.44 * smoothstep(0.0, 0.75, ndv);
  // light gathered on the inside, opposite the lamp
  float inner = pow(max(dot(n, normalize(vec3(0.46, -0.66, 0.60))), 0.0), 2.6);
  col += tint * inner * (0.30 + 0.42 * swirl);
  // the comet burns
  if (comet > 0.5) {
    float flame = bnoise(q * 2.6 + vec2(0.0, -uTime * 2.4)) * 0.6 + bnoise(q * 5.5 + vec2(uTime * 1.1, -uTime * 3.6)) * 0.4;
    col = mix(vec3(1.05, 0.26, 0.02), vec3(1.45, 1.02, 0.42), smoothstep(0.28, 0.9, flame + 0.3 * ndv)) * (0.6 + 0.6 * ndv);
  }
  // the emblem, a little below the surface: pale, with a shadow under it
  vec2 iuv = n.xy * 0.84 + 0.5;
  float icon = max(vMisc.x, 0.0);
  float inside = step(0.0, iuv.x) * step(iuv.x, 1.0) * step(0.0, iuv.y) * step(iuv.y, 1.0) * (1.0 - comet);
  float em = texture2D(uIcons, vec2((clamp(iuv.x, 0.01, 0.99) + icon) / 6.0, iuv.y)).r * inside;
  vec2 suv = iuv + vec2(-0.05, 0.055);
  float sh = texture2D(uIcons, vec2((clamp(suv.x, 0.01, 0.99) + icon) / 6.0, clamp(suv.y, 0.0, 1.0))).r * inside;
  col = mix(col, deep * 0.5, sh * 0.6 * (1.0 - em));
  col = mix(col, mix(vColor, vec3(1.0), 0.80) * (0.82 + 0.2 * wrap), em * 0.94);
  // rim: a thin line of light around the edge
  float fres = pow(1.0 - ndv, 4.2);
  col += tint * fres * 0.62;
  // mirrored in the skin: the lights in the sky above (wilder when the board is bursting), a lantern either side
  vec3 r = reflect(-v, n);
  vec3 env = vec3(0.10, 0.92, 0.54) * smoothstep(0.12, 0.5, r.y) * (1.0 - smoothstep(0.5, 0.98, r.y)) * (0.55 + 0.45 * sin(r.x * 6.0 + uTime * 0.4 + seed)) * (0.42 + 1.1 * uEnergy);
  env += vec3(1.0, 0.56, 0.22) * (pow(max(dot(r, normalize(vec3(-0.80, -0.20, 0.56))), 0.0), 20.0) + pow(max(dot(r, normalize(vec3(0.80, -0.20, 0.56))), 0.0), 20.0)) * 1.5;
  col += env * (0.03 + 0.97 * pow(1.0 - ndv, 2.4)) * (1.0 - 0.6 * comet);
  // a soap-film sheen where the skin turns away
  vec3 sheen = 0.5 + 0.5 * cos(6.2832 * (ndv * 1.25 + seed * 0.13 + vec3(0.0, 0.33, 0.67)));
  col += sheen * pow(1.0 - ndv, 3.4) * 0.14 * (1.0 - comet);
  // highlights: a soft window, a pin of light, a small glint low on the right
  vec3 h = normalize(L + v);
  float spec = pow(max(dot(n, h), 0.0), 160.0) * 2.4;
  vec2 hp = n.xy - vec2(-0.36, 0.50);
  hp = vec2(hp.x * 0.80 + hp.y * 0.60, -hp.x * 0.60 + hp.y * 0.80);
  float win = smoothstep(0.215, 0.085, length(hp * vec2(0.72, 1.95)));
  col += vec3(1.0) * (win * 0.55 * (0.72 + 0.28 * (1.0 - bowl) + 0.5 * max(dimple, 0.0)) + spec);
  col += vec3(1.0) * smoothstep(0.075, 0.02, length(n.xy - vec2(0.43, -0.53))) * 0.30;
  // a bubble the ball in play would pop breathes with light
  float pulse = 0.5 + 0.5 * sin(uTime * 4.2 - vMisc.w * 0.7);
  col += tint * vMisc.z * (0.02 + 0.40 * fres + 0.12 * pulse);
  col = mix(col, mix(vColor, vec3(1.0), 0.55) * 2.1, clamp(vMisc.y, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Sparks, glints and droplets: one cloud of points, added to the picture. */
class Sparks {
  readonly points: THREE.Points;
  private n: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private kind: Float32Array;
  private base: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private cursor = 0;
  readonly material: THREE.ShaderMaterial;
  constructor(n: number) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.kind = new Float32Array(n);
    this.base = new Float32Array(n);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.grav = new Float32Array(n);
    this.drag = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1));
    geo.setAttribute("aKind", new THREE.BufferAttribute(this.kind, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 1000 }, uLake: { value: LAKE_Y } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aKind;
        uniform float uPx; uniform float uLake;
        varying vec3 vColor; varying float vAlpha; varying float vKind;
        void main() {
          vColor = aColor; vAlpha = aAlpha; vKind = aKind;
          vec3 p = position;
          if (aKind > 9.5) {
            // its image in the lake: where the eye's line to the mirrored point meets the water
            vKind = aKind - 10.0;
            vec3 m = vec3(p.x, 2.0 * uLake - p.y, p.z);
            float t = clamp((uLake + 0.04 - cameraPosition.y) / min(-0.001, m.y - cameraPosition.y), 0.0, 1.0);
            p = cameraPosition + (m - cameraPosition) * t;
            vAlpha *= 0.42;
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = max(1.0, aSize * uPx / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vAlpha; varying float vKind;
        void main() {
          if (vAlpha <= 0.001) discard;
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          float a;
          if (vKind < 0.5) {
            a = pow(smoothstep(0.5, 0.0, d), 1.6);
          } else if (vKind < 1.5) {
            // a four-pointed glint
            float cross = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 5.0) + exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 5.0);
            a = cross * 0.9 + pow(smoothstep(0.18, 0.0, d), 2.0);
            a *= smoothstep(0.5, 0.3, d);
          } else if (vKind < 2.5) {
            // a tiny bubble: a ring with a glint
            a = smoothstep(0.08, 0.0, abs(d - 0.36)) * 0.9 + smoothstep(0.1, 0.0, length(p - vec2(-0.14, -0.14))) * 0.8;
          } else {
            // a firefly: a hard little light in a soft glow
            a = pow(smoothstep(0.5, 0.0, d), 2.2) * 0.55 + smoothstep(0.13, 0.03, d);
          }
          gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, colour: THREE.Color, size: number, life: number, kind = 0, grav = 0, drag = 0): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.n;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = colour.r;
    this.col[i * 3 + 1] = colour.g;
    this.col[i * 3 + 2] = colour.b;
    this.base[i] = size;
    this.kind[i] = kind;
    this.life[i] = life;
    this.max[i] = life;
    this.grav[i] = grav;
    this.drag[i] = drag;
  }
  update(dt: number): void {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= k;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = Math.max(0, this.life[i] / this.max[i]);
      if (this.kind[i] === 3 || this.kind[i] === 13) {
        // a firefly wanders, and glows in slow pulses
        const t = this.life[i] * 0.9 + this.max[i] * 7.3;
        this.vel[i * 3] += Math.sin(t * 1.3) * 0.9 * dt;
        this.vel[i * 3 + 1] += Math.cos(t * 1.9) * 0.7 * dt;
        this.alpha[i] = Math.sin(Math.PI * f) * Math.max(0, Math.sin(t * 1.1)) ** 1.5;
        this.size[i] = this.base[i];
        continue;
      }
      this.alpha[i] = Math.min(1, f * 2.2);
      this.size[i] = this.base[i] * (0.45 + 0.55 * f);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
    g.attributes.aKind.needsUpdate = true;
  }
  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

export class BubbleShooterMode implements GameMode {
  readonly id = "bubble-shooter";
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.5, 400);
  private ctx: ModeContext;
  private stage: BubbleStage;
  private colours = PALETTE.map((hex) => new THREE.Color(hex));
  private white = new THREE.Color(0xffffff);

  // rules
  private cells: Cells = emptyCells();
  private spec: LevelSpec = buildLevel(1);
  private rand = mulberry32(1);
  private level = 1;
  private score = 0;
  private shownScore = 0;
  private best = 0;
  private streak = 0;
  private shotsLeft = 0;
  private shotNo = 0;
  private current = 0;
  private next = 0;
  private phase: Phase = "intro";
  private phaseT = 0;
  private time = 0;
  private bubblesAtStart = 1;

  // the bubbles on screen
  private orbs: (Orb | null)[] = new Array<Orb | null>(MAX_ROWS * COLS).fill(null);
  private loose: Loose[] = [];
  private mesh: THREE.InstancedMesh;
  private shadows: THREE.InstancedMesh;
  private aColor = new Float32Array(MAX_INSTANCES * 3);
  private aMisc = new Float32Array(MAX_INSTANCES * 4);
  private bubbleMat: THREE.ShaderMaterial;
  private targets: Uint8Array = new Uint8Array(MAX_ROWS * COLS);
  private sparks = new Sparks(4200);
  private shards = new Shards(2200);
  private halos: THREE.InstancedMesh;
  private panelBalls = new GlassPanel(2.5, 1.9);
  private panelScore = new GlassPanel(3.75, 1.9);
  private rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; life: number; from: number; to: number }[] = [];
  private guide: THREE.InstancedMesh;
  private ghost: THREE.Mesh;
  private golfBall: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private launchFlash: THREE.Sprite | null = null;

  // the shot in the air
  private trace: Trace | null = null;
  private shotS = 0;
  private shotSpeed = 30;
  private shotColour = 0;
  private shotSeg = 1;
  private shotPos = new THREE.Vector3();
  private aimAngle = 0;
  private needleAngle = 0;
  private rollT = 0;
  private rollTime = 0.34;
  private cupT = 1; // the next bubble sliding into the launcher (0..1)
  private pending: { at: number; fn: () => void }[] = [];
  private unsubs: (() => void)[] = [];

  // pointer aim (mouse)
  private hoverAngle: number | null = null;
  private tipAngle: number | null = null;
  private hoverAt = -10;
  private guideAlpha = 0;
  private guideAngle = 0;

  // camera
  private camY = 5;
  private camD = 20;
  private shake = 0;
  private punch = 0;
  private flyT = 0;
  private moteT = 0;
  private dolly = 0;
  private firefly = new THREE.Color(0.95, 1.25, 0.38);
  private mote = new THREE.Color(0.075, 0.07, 0.04);
  /** where the camera leans in to when something big happens, and how much (dies away) */
  private focusX = 0;
  private focusY = 5;
  private focusAmt = 0;

  // time: the game's own clock can run slow for a moment (the clock of the scenery and the camera never does)
  private clock = 0;
  private timeScale = 1;
  private slowT = 0;
  private slowTo = 1;
  /** how wild the northern lights are */
  private energy = 0;
  private celebrate = 0;
  private tintTarget = new THREE.Color(0.1, 1, 0.5);
  private rockets: { x: number; y: number; z: number; vy: number; fuse: number; colour: number }[] = [];
  private meteors: { x: number; y: number; z: number; vx: number; vy: number; life: number }[] = [];
  private meteorT = 5;
  private soundAt = 0;
  private gold = new THREE.Color(1, 0.72, 0.3);

  // HUD
  private hud = document.createElement("div");
  private elLevel!: HTMLElement;
  private elBest!: HTMLElement;
  private elCall!: HTMLElement;
  private elCard!: HTMLElement;
  private elPops!: HTMLElement;
  private nextSlot!: HTMLElement;
  private beamL!: HTMLElement;
  private beamR!: HTMLElement;
  private viewW = 1920;
  private viewH = 1080;
  private lastShot: { measured: boolean; ballSpeedMs: number; launchAngleDeg: number; distanceM: number } | null = null;

  private tmpV = new THREE.Vector3();
  private tmpM = new THREE.Matrix4();
  private tmpP: Point = { x: 0, d: 0 };
  private onMove = (e: PointerEvent) => this.pointerMove(e);
  private onLeave = () => {
    this.hoverAngle = null;
  };

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.scene.userData.__aaaPost = {
      bloomStrength: 0.36,
      bloomRadius: 0.55,
      bloomThreshold: 1.0,
      vignetteStrength: 0.3,
      contrast: 1.05,
      saturation: 1.12,
      warmHighlights: 0.14,
      coolShadows: 0.22,
    };
    this.stage = buildBubbleStage(this.scene, ctx.renderer);

    // bubbles
    const icons = iconAtlas();
    this.bubbleMat = new THREE.ShaderMaterial({
      uniforms: { uIcons: { value: icons }, uTime: { value: 0 }, uEnergy: this.stage.uniforms.uEnergy },
      vertexShader: BUBBLE_VERT,
      fragmentShader: BUBBLE_FRAG,
    });
    const geo = new THREE.SphereGeometry(0.5, 40, 28);
    geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(this.aColor, 3));
    geo.setAttribute("aMisc", new THREE.InstancedBufferAttribute(this.aMisc, 4));
    this.mesh = new THREE.InstancedMesh(geo, this.bubbleMat, MAX_INSTANCES);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.scene.add(this.mesh);

    this.shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.6, color: 0x000814 }),
      MAX_INSTANCES,
    );
    this.shadows.frustumCulled = false;
    this.shadows.count = 0;
    this.shadows.renderOrder = -4;
    this.scene.add(this.shadows);

    // the light each bubble throws on the pane behind it
    const glowMap = this.stage.lanterns[0]?.glow.material.map ?? null;
    this.halos = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2.6, 2.6),
      new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.1, toneMapped: false }),
      MAX_INSTANCES,
    );
    this.halos.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INSTANCES * 3), 3);
    this.halos.frustumCulled = false;
    this.halos.count = 0;
    this.halos.renderOrder = -3.5;
    this.scene.add(this.halos);

    // balls left and the score, etched in light on the pane either side of the launcher
    this.panelBalls.mesh.position.set(-5.0, -0.12, 0.08);
    this.panelScore.mesh.position.set(4.42, -0.12, 0.08);
    this.scene.add(this.panelBalls.mesh, this.panelScore.mesh);

    this.scene.add(this.shards.mesh);
    this.shards.onClatter = (speed) => {
      // (splinters on the boards: a tinkle now and then, not one for each)
      if (this.clock - this.soundAt < 0.06) return;
      this.soundAt = this.clock;
      this.ctx.audio.glassTinkle(Math.min(1, speed / 14));
    };
    this.scene.add(this.sparks.points);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 56), mat);
      mesh.visible = false;
      mesh.renderOrder = 18;
      this.scene.add(mesh);
      this.rings.push({ mesh, mat, t: 0, life: 0, from: 0.4, to: 1.6 });
    }

    // the dotted line of a pointer's aim, and the place the bubble would stick
    this.guide = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.085, 14),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      64,
    );
    this.guide.frustumCulled = false;
    this.guide.count = 0;
    this.guide.renderOrder = 15;
    this.guide.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(64 * 3), 3);
    this.scene.add(this.guide);
    this.ghost = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.47, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    this.ghost.renderOrder = 15;
    this.scene.add(this.ghost);

    // the golf ball that runs up the ramp
    this.golfBall = createGolfBall(0.34);
    this.golfBall.visible = false;
    this.scene.add(this.golfBall);
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.visible = false;
    this.scene.add(this.ballShadow);
    const glowTex = this.stage.lanterns[0]?.glow.material.map ?? null;
    if (glowTex) {
      this.launchFlash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      this.launchFlash.position.set(0, 0, BUBBLE_Z + 0.6);
      this.launchFlash.scale.setScalar(3);
      this.launchFlash.renderOrder = 19;
      this.scene.add(this.launchFlash);
    }

    // fireflies already out over the course when the game opens
    for (let i = 0; i < 46; i++) this.emitFirefly(1 + Math.random() * 8);
    this.buildHud();
    try {
      this.best = Math.max(0, Number(window.localStorage.getItem(BEST_KEY)) || 0);
    } catch {
      this.best = 0;
    }
    this.resize(window.innerWidth || 1920, window.innerHeight || 1080);
  }

  // ------------------------------------------------------------------------------------------
  // HUD

  private buildHud(): void {
    this.hud.className = "bub-hud";
    this.hud.innerHTML =
      '<div class="bub-beam bub-beam-l"><span data-l="level"></span><strong data-level>1</strong></div>' +
      '<div class="bub-beam bub-beam-r"><span data-l="best"></span><strong data-best>0</strong></div>' +
      '<div class="bub-nextslot"><i></i><span data-l="next"></span></div>' +
      '<div class="bub-call" data-call></div>' +
      '<div class="bub-card" data-card></div>' +
      '<div class="bub-pops" data-pops></div>';
    const q = (sel: string) => this.hud.querySelector(sel) as HTMLElement;
    this.elLevel = q("[data-level]");
    this.elBest = q("[data-best]");
    this.elCall = q("[data-call]");
    this.elCard = q("[data-card]");
    this.elPops = q("[data-pops]");
    this.nextSlot = q(".bub-nextslot");
    this.beamL = q(".bub-beam-l");
    this.beamR = q(".bub-beam-r");
    this.labelHud();
  }

  private labelHud(): void {
    const labels: Record<string, string> = {
      level: L("HÅL", "HOLE"),
      best: L("BÄSTA", "BEST"),
      next: L("NÄSTA", "NEXT"),
    };
    this.hud.querySelectorAll<HTMLElement>("[data-l]").forEach((el) => {
      el.textContent = labels[el.dataset.l ?? ""] ?? "";
    });
  }

  private fmt(n: number): string {
    return n.toLocaleString(getLocale() === "sv" ? "sv-SE" : "en-US");
  }

  private project(x: number, y: number, z: number): { x: number; y: number } {
    this.tmpV.set(x, y, z).project(this.camera);
    return { x: (this.tmpV.x * 0.5 + 0.5) * this.viewW, y: (-this.tmpV.y * 0.5 + 0.5) * this.viewH };
  }

  private layoutHud(): void {
    const a = this.project(0, 0, BUBBLE_Z);
    const b = this.project(1, 0, BUBBLE_Z);
    const u = Math.max(8, b.x - a.x);
    const unit = u.toFixed(2) + "px";
    if (this.hud.dataset.u !== unit) {
      this.hud.dataset.u = unit;
      this.hud.style.setProperty("--u", unit);
    }
    const place = (el: HTMLElement, x: number, y: number) => {
      const p = this.project(x, y, BUBBLE_Z);
      // (the translate property, not transform: a scale animated on the element then grows it about its own middle)
      const value = `calc(${p.x.toFixed(1)}px - 50%) calc(${p.y.toFixed(1)}px - 50%)`;
      if (el.dataset.at === value) return;
      el.dataset.at = value;
      el.style.translate = value;
    };
    place(this.nextSlot, NEXT_X, NEXT_Y);
    place(this.beamL, -4.6, TOP_Y + 0.44);
    place(this.beamR, 4.6, TOP_Y + 0.44);
    place(this.elCall, 0, 3.6);
    place(this.elCard, 0, 6.2);
  }

  /** The figures on the pane (drawn again only when they change), and with `force` the beam's too. */
  private refreshHud(force = false): void {
    const playing = this.phase !== "clear" && this.phase !== "over";
    this.panelBalls.set({ label: L("BOLLAR", "BALLS"), value: String(this.shotsLeft), warn: playing && this.shotsLeft <= 3 });
    const armed = this.current === COMET && playing;
    this.panelScore.set({
      label: L("POÄNG", "SCORE"),
      value: this.fmt(this.shownScore),
      mult: Math.max(1, Math.min(5, this.streak)),
      pips: this.streak % COMET_EVERY,
      armed,
    });
    if (force) {
      this.elLevel.textContent = String(this.level);
      this.elBest.textContent = this.fmt(this.best);
    }
  }

  private call(text: string, tone: "good" | "great" | "miss" = "good", sub = ""): void {
    // (each line carries its text twice: the copy behind it is the dark outline, see .bub-call in style.css)
    this.elCall.textContent = "";
    for (const [tag, line] of [
      ["span", text],
      ["small", sub],
    ] as const) {
      if (!line) continue;
      const el = document.createElement(tag);
      el.textContent = line;
      el.dataset.text = line;
      this.elCall.append(el);
    }
    this.elCall.className = "bub-call";
    void this.elCall.offsetWidth;
    this.elCall.className = "bub-call show " + tone;
  }

  private popup(x: number, y: number, text: string, colour: string, big = false): void {
    const p = this.project(x, y, BUBBLE_Z + 0.5);
    const el = document.createElement("div");
    el.className = "bub-pop" + (big ? " big" : "");
    el.textContent = text;
    el.style.left = p.x.toFixed(1) + "px";
    el.style.top = p.y.toFixed(1) + "px";
    el.style.setProperty("--c", colour);
    el.addEventListener("animationend", () => el.remove());
    this.elPops.append(el);
  }

  private showCard(html: string, tone: string): void {
    this.elCard.innerHTML = html;
    this.elCard.className = "bub-card";
    void this.elCard.offsetWidth;
    this.elCard.className = "bub-card show " + tone;
  }

  private hideCard(): void {
    this.elCard.className = "bub-card";
  }

  // ------------------------------------------------------------------------------------------
  // The round

  start(): void {
    document.body.append(this.hud);
    const canvas = this.ctx.renderer.domElement;
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerleave", this.onLeave);
    this.unsubs.push(
      onLocaleChange(() => {
        this.labelHud();
        this.refreshHud(true);
        if (this.phase === "ready") this.readyHint();
      }),
      onRoundSetupChange(() => {
        if (this.phase !== "ready") return;
        this.findTip();
        this.readyHint();
      }),
      onPlayerProfileChange(() => {
        if (this.phase !== "ready") return;
        this.findTip();
        this.readyHint();
      }),
    );
    this.restart();
  }

  restart(): void {
    kidsRoundStarted();
    this.score = 0;
    this.shownScore = 0;
    this.streak = 0;
    this.shotNo = 0;
    this.lastShot = null;
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.startLevel(1);
  }

  private startLevel(level: number): void {
    this.level = level;
    this.spec = buildLevel(level, false);
    this.cells = this.spec.cells.slice();
    this.rand = mulberry32(4241 + level * 131 + Math.floor(Math.random() * 1e6));
    this.shotsLeft = this.spec.shots;
    this.bubblesAtStart = countBubbles(this.cells);
    this.pending.length = 0;
    this.loose.length = 0;
    this.trace = null;
    this.golfBall.visible = false;
    this.ballShadow.visible = false;
    this.orbs.fill(null);
    for (let r = 0; r < MAX_ROWS; r++) {
      for (let c = 0; c < rowLen(r); c++) {
        const colour = this.cells[cellIndex(r, c)];
        if (colour === EMPTY) continue;
        const orb = this.makeOrb(r, c, colour);
        // they swell into place row by row, from the middle outwards
        orb.age = -(0.25 + r * 0.07 + Math.abs(orb.x) * 0.028);
        this.orbs[cellIndex(r, c)] = orb;
      }
    }
    this.current = nextColour(this.cells, this.rand);
    this.next = nextColour(this.cells, this.rand, this.current);
    this.cupT = 1;
    this.aimAngle = 0;
    this.dolly = 1;
    this.tipAngle = null;
    this.hideCard();
    this.setPhase("intro");
    this.refreshTargets();
    this.refreshHud(true);
    this.call(L("HÅL ", "HOLE ") + level, "good", SHAPE_NAMES[this.spec.shape]?.[getLocale() === "sv" ? 0 : 1] ?? "");
    this.ctx.setHint(L("Gör dig redo …", "Get ready …"));
    this.later(0.5, () => this.ctx.audio.bubble());
  }

  private makeOrb(r: number, c: number, colour: number): Orb {
    return { r, c, colour, x: cellX(r, c), y: TOP_Y - cellD(r), ox: 0, oy: 0, vx: 0, vy: 0, age: 1, flash: 0, seed: (r * 7 + c * 13) % 17 };
  }

  private setPhase(phase: Phase): void {
    this.phase = phase;
    this.phaseT = 0;
  }

  private later(delay: number, fn: () => void): void {
    this.pending.push({ at: this.time + delay, fn });
  }

  private readyHint(): void {
    if (this.current === COMET) {
      this.ctx.setHint(L("Kometen är laddad · sikta där det hänger flest!", "The comet is loaded · aim where the most hang!"));
      return;
    }
    this.ctx.setHint(
      L("Sikta på bubblor i bollens färg · tre eller fler spricker", "Aim at bubbles of the ball's colour · three or more pop"),
    );
  }

  /** Barn: the shot that would pop the most, shown as a dotted line to aim along. */
  /** One firefly, somewhere over the two shores or low over the water between them. */
  private emitFirefly(life: number): void {
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = Math.random() < 0.75 ? side * (9.5 + Math.random() * 10) : (Math.random() - 0.5) * 18;
    const z = -3.5 - Math.random() * 9;
    const y = LAKE_Y + 0.6 + Math.random() * (Math.abs(x) > 9 ? 5.5 : 2.2);
    const vx = (Math.random() - 0.5) * 0.5;
    const vy = (Math.random() - 0.5) * 0.3;
    const size = 0.26 + Math.random() * 0.14;
    this.sparks.emit(x, y, z, vx, vy, 0, this.firefly, size, life, 3, 0, 0.6);
    // (and its image in the water: kind + 10 is drawn mirrored in the pond)
    if (Math.abs(x) < 12) this.sparks.emit(x, y, z, vx, vy, 0, this.firefly, size, life, 13, 0, 0.6);
  }

  private findTip(): void {
    this.tipAngle = null;
    if (!partyAssistance("active")) return;
    let best = 0;
    let bestGain = 0;
    for (let a = -1.1; a <= 1.1001; a += 0.02) {
      let gain = 0;
      const trace = traceShot(this.cells, a);
      // (straight shots only: one off a wall is too much to ask)
      if (trace.bounces > 0) continue;
      if (this.current === COMET) gain = cometGain(this.cells, a);
      else {
        if (!trace.cell) continue;
        const res = landBubble(this.cells.slice(), trace.cell, this.current);
        if (res.popped.length === 0) continue;
        gain = res.popped.length + res.dropped.length;
      }
      // (straighter shots are easier to hit: a far-out angle must pop more to be the tip)
      gain -= Math.abs(a) * 1.5;
      if (gain > bestGain) {
        bestGain = gain;
        best = a;
      }
    }
    if (bestGain > 0) this.tipAngle = best;
  }

  private refreshTargets(): void {
    const none = this.phase === "over" || this.phase === "clear" || this.current === COMET;
    this.targets = none ? new Uint8Array(MAX_ROWS * COLS) : targetsFor(this.cells, this.current);
    this.stage.setAccent(this.colours[this.current] ?? this.white);
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: true, shot: this.phase === "ready" || this.phase === "over" };
  }

  hasUnfinishedPlay(): boolean {
    return false;
  }

  onBallReady(): void {}
  onImpact(): void {}

  onShot(event: ShotEvent): void {
    if (this.phase === "over") {
      this.restart();
      return;
    }
    if (this.phase !== "ready") return;
    const launch = launchFromShot(event);
    this.lastShot = {
      measured: event.ballSpeedMs !== undefined,
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      distanceM: Math.round(event.totalDistance ?? launch.ballSpeedMs * 2.2),
    };
    // where on the board the swing was aimed, then the angle that takes the bubble there
    // (the Barn profile straightens every swing for the games where straight is good; here the
    // player aims to the side on purpose, so the direction is taken as it was struck)
    const kids = partyAssistance("shooter");
    const direction = kids ? event.direction / getProfileForgiveness("kids").directionScale : event.direction;
    const aimX = (direction / AIM_RANGE) * HALF_W;
    let angle = angleForAim(this.cells, aimX);
    // (the comet needs no help: whatever it strikes, it bursts)
    if (this.current !== COMET) angle = assistAim(this.cells, angle, this.current, kids ? 0.15 : 0.035, kids);
    this.fire(angle, THREE.MathUtils.clamp(launch.ballSpeedMs / 55, 0.25, 1), direction);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (this.phase === "over") {
      this.restart();
      return true;
    }
    if (this.phase !== "ready") return true;
    const angle = this.angleFromPointer(event);
    if (angle === null) return true;
    // plain click = aim only; Shift + click = shoot toward the clicked point (no aim help)
    this.aimAngle = angle;
    this.hoverAngle = angle;
    this.hoverAt = this.time;
    if (!event.shiftKey) return true;
    this.lastShot = null;
    this.fire(angle, 0.6, angle * 0.2);
    return true;
  }

  private angleFromPointer(event: PointerEvent): number | null {
    const rect = this.ctx.renderer.domElement.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    // where the pointer's ray meets the plane the bubbles hang in
    const origin = this.camera.position;
    const dir = this.tmpV.set(nx, ny, 0.5).unproject(this.camera).sub(origin).normalize();
    if (Math.abs(dir.z) < 1e-5) return null;
    const t = (BUBBLE_Z - origin.z) / dir.z;
    const wx = origin.x + dir.x * t;
    const wy = origin.y + dir.y * t;
    if (wy < 0.35) return THREE.MathUtils.clamp(Math.sign(wx) * MAX_AIM, -MAX_AIM, MAX_AIM);
    return THREE.MathUtils.clamp(Math.atan2(wx, wy), -MAX_AIM, MAX_AIM);
  }

  private pointerMove(event: PointerEvent): void {
    this.hoverAngle = this.angleFromPointer(event);
    this.hoverAt = this.time;
  }

  private fire(angle: number, power: number, sway: number): void {
    this.shotNo++;
    this.shotsLeft--;
    this.aimAngle = angle;
    this.trace = traceShot(this.cells, angle);
    this.shotColour = this.current;
    this.shotSpeed = 20 + 9 * power;
    this.shotS = 0;
    this.shotSeg = 1;
    this.rollT = 0;
    this.rollTime = 0.52 - 0.14 * power;
    this.golfBall.visible = true;
    this.golfBall.userData.sway = THREE.MathUtils.clamp(sway, -0.6, 0.6);
    this.ballShadow.visible = true;
    this.setPhase("roll");
    this.ctx.audio.hit(0.45 + 0.5 * power);
    this.refreshHud();
    this.ctx.setHint("");
  }

  private launch(): void {
    this.golfBall.visible = false;
    this.ballShadow.visible = false;
    this.setPhase("flight");
    this.punch = 1;
    this.ctx.audio.whoosh(0.7);
    if (this.launchFlash) this.launchFlash.material.opacity = 1;
    const col = this.colours[this.shotColour];
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 6;
      this.sparks.emit(0, 0, BUBBLE_Z + 0.3, Math.cos(a) * s, Math.sin(a) * s * 0.7 + 1.5, Math.random() * 2, i % 3 === 0 ? this.white : col, 0.16 + Math.random() * 0.2, 0.35 + Math.random() * 0.3, i % 4 === 0 ? 1 : 0, 3, 2.5);
    }
    this.ring(0, 0, col, 0.5, 2.4, 0.34);
    this.stage.flash(0, 0.4, 2.2, col, 70);
  }

  private ring(x: number, y: number, colour: THREE.Color, from: number, to: number, life: number): void {
    const r = this.rings.find((e) => e.t >= e.life) ?? this.rings[0];
    r.mesh.position.set(x, y, BUBBLE_Z + 0.55);
    r.mat.color.copy(colour);
    r.t = 0;
    r.life = life;
    r.from = from;
    r.to = to;
    r.mesh.visible = true;
  }

  /** The game runs slow for a moment (the scenery and the camera do not). */
  private slowMo(scale: number, seconds: number): void {
    this.slowTo = Math.min(this.slowTo, scale);
    this.slowT = Math.max(this.slowT, seconds);
  }

  /** The camera leans in towards a point on the board. */
  private focus(x: number, y: number, amount: number): void {
    this.focusX = x;
    this.focusY = y;
    this.focusAmt = Math.max(this.focusAmt, amount);
  }

  /** Splinters of a bubble's glass, flung out from its skin (and away from a blast, when there was one). */
  private shatter(x: number, y: number, z: number, colour: number, count: number, speed: number, awayX = 0, awayY = 0): void {
    const col = this.colours[colour] ?? this.white;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const lift = (Math.random() - 0.5) * 1.7;
      const dx = Math.cos(a) * Math.cos(lift);
      const dy = Math.sin(a) * Math.cos(lift);
      // (towards the eye more than away: the pane is behind)
      const dz = Math.abs(Math.sin(lift)) * 0.9 + 0.15;
      const sp = speed * (0.4 + Math.random() * 0.95);
      this.shards.spawn(x + dx * 0.38, y + dy * 0.38, z + dz * 0.3, dx * sp + awayX, dy * sp + 1.6 + awayY, dz * sp, col, 0.11 + Math.random() * 0.1, 2.6 + Math.random() * 2.6);
    }
  }

  /** A bubble bursts: its glass flies, drops and glints of its colour, a flash, a ring. */
  private burst(x: number, y: number, colour: number, strength = 1, ringed = true, z = BUBBLE_Z, awayX = 0, awayY = 0): void {
    const col = this.colours[colour] ?? this.white;
    const n = Math.round(11 * strength);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const s = (2.6 + Math.random() * 6.2) * strength;
      // glints, tiny bubbles that drift up, and drops of colour that fall
      const kind = i % 5 === 0 ? 1 : i % 3 === 0 ? 2 : 0;
      this.sparks.emit(
        x + Math.cos(a) * 0.25,
        y + Math.sin(a) * 0.25,
        z + 0.35 + Math.random() * 0.3,
        Math.cos(a) * s + awayX * 0.4,
        Math.sin(a) * s + 1.4 + awayY * 0.4,
        (Math.random() - 0.3) * 2,
        kind === 1 ? this.white : col,
        kind === 1 ? 0.62 : kind === 2 ? 0.3 + Math.random() * 0.14 : 0.3 + Math.random() * 0.26,
        0.45 + Math.random() * 0.45,
        kind,
        kind === 2 ? -1.6 : 11,
        2.6,
      );
    }
    this.shatter(x, y, z, colour, Math.round(13 * strength), 5.2 * Math.min(1.5, strength), awayX, awayY);
    // the flash where it burst
    this.sparks.emit(x, y, z + 0.5, 0, 0, 0, col, Math.min(3.2, 2.3 * strength), 0.2, 0, 0, 0);
    this.sparks.emit(x, y, z + 0.5, 0, 0, 0, this.white, Math.min(1.4, strength), 0.12, 0, 0, 0);
    if (ringed) this.ring(x, y, col, 0.45, 1.3 + 0.4 * strength, 0.32);
    // the lights in the sky take its colour and flare
    this.energy = Math.min(2, this.energy + 0.07 * strength);
    this.tintTarget.copy(col);
    this.stage.pulse(col, 0.5 * strength);
    if (this.clock - this.soundAt > 0.05) {
      this.soundAt = this.clock;
      this.ctx.audio.glassBreak(Math.min(1, 0.45 * strength));
    }
  }

  /** The comet strikes: a wall of light, three rings, fire in every direction. */
  private cometBlast(x: number, y: number): void {
    const hot = this.colours[COMET];
    this.ring(x, y, this.white, 0.6, COMET_RADIUS * 2.4, 0.5);
    this.ring(x, y, hot, 0.4, COMET_RADIUS * 1.8, 0.42);
    this.ring(x, y, this.gold, 0.3, COMET_RADIUS * 1.2, 0.34);
    for (let i = 0; i < 110; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 3 + Math.random() * 15;
      const kind = i % 4 === 0 ? 1 : 0;
      this.sparks.emit(x, y, BUBBLE_Z + 0.4 + Math.random() * 0.5, Math.cos(a) * s, Math.sin(a) * s, (Math.random() - 0.2) * 5, i % 3 === 0 ? this.white : i % 3 === 1 ? hot : this.gold, kind ? 0.8 : 0.3 + Math.random() * 0.35, 0.5 + Math.random() * 0.7, kind, 7, 2.2);
    }
    // (short: the game is running slow just now, and the blast should not hide what it does)
    this.sparks.emit(x, y, BUBBLE_Z + 0.8, 0, 0, 0, this.white, 6.5, 0.07, 0, 0, 0);
    this.sparks.emit(x, y, BUBBLE_Z + 0.8, 0, 0, 0, hot, 10, 0.14, 0, 0, 0);
    this.shatter(x, y, BUBBLE_Z, COMET, 26, 11);
    this.stage.flash(x, y, 3.2, hot, 520);
    this.stage.flash(x, y, 9, this.white, 260);
    this.shake = 1;
    this.energy = 2;
    this.tintTarget.copy(hot);
    this.stage.pulse(hot, 1);
    this.ctx.audio.explode();
  }

  private land(): void {
    const trace = this.trace;
    if (!trace) return;
    this.trace = null;
    const end = trace.points[trace.points.length - 1];
    const ex = end.x;
    const ey = TOP_Y - end.d;
    const colour = this.shotColour;
    const comet = colour === COMET;
    let total = 0;
    let resolve = 0.32;
    let landing: Landing | null = null;
    if (comet) {
      landing = blastBubbles(this.cells, end, COMET_RADIUS);
      this.cometBlast(ex, ey);
    } else if (trace.cell) {
      landing = landBubble(this.cells, trace.cell, colour);
      const orb = this.makeOrb(trace.cell.r, trace.cell.c, colour);
      orb.flash = 0.16;
      this.orbs[cellIndex(orb.r, orb.c)] = orb;
    } else {
      // nowhere left to stick: the bubble bursts where it stopped
      this.burst(ex, ey, colour, 1.2);
      this.ctx.audio.retry();
      this.streak = 0;
      this.call(L("FULLT!", "FULL!"), "miss");
    }
    if (landing) {
      // the blow travels through the bubbles around it
      const last = trace.points[trace.points.length - 2] ?? trace.points[0];
      const dirX = ex - last.x;
      const dirY = -(end.d - last.d);
      const dl = Math.hypot(dirX, dirY) || 1;
      const reach = comet ? 6.5 : 3.6;
      const blow = comet ? 16 : 5.5;
      for (const o of this.orbs) {
        if (!o) continue;
        const dx = o.x - ex;
        const dy = o.y - ey;
        const dist = Math.hypot(dx, dy);
        if (dist > reach) continue;
        const k = (1 - dist / reach) ** 2 * blow;
        o.vx += ((dx / (dist || 1)) * 0.55 + (dirX / dl) * 0.45) * k;
        o.vy += ((dy / (dist || 1)) * 0.55 + (dirY / dl) * 0.45) * k;
      }
      this.shake = Math.min(1, this.shake + 0.22);
      kidsResult(landing.popped.length > 0 ? "hit" : "miss", this.project(ex, ey, BUBBLE_Z));
      if (landing.popped.length > 0) {
        this.streak++;
        const mult = Math.max(1, Math.min(5, this.streak));
        total = landingPoints(landing, this.streak);
        const maxStep = landing.popped.reduce((m, p) => Math.max(m, p.step), 0);
        const gap = comet ? 0.04 : Math.max(0.03, Math.min(0.06, 0.42 / Math.max(1, maxStep)));
        for (const p of landing.popped) this.later(0.06 + p.step * gap, () => this.popOrb(p, p.step, comet ? ex : null, ey));
        const popEnd = 0.06 + maxStep * gap + 0.12;
        landing.dropped.forEach((p, i) => this.later(popEnd + i * 0.014, () => this.dropOrb(p, i)));
        const n = landing.popped.length + landing.dropped.length;
        const last1 = landing.cleared;
        // a big one is seen slowly, from closer in
        if (comet || last1 || n >= 9) {
          this.slowMo(comet || last1 ? 0.2 : 0.32, comet || last1 ? 0.6 : 0.38);
          this.focus(ex, ey, comet || last1 ? 1 : 0.6);
        }
        if (!comet) this.stage.flash(ex, ey, 2.6, this.colours[colour], 50 + n * 16);
        this.energy = Math.min(2, this.energy + 0.2 + n * 0.03);
        this.later(popEnd * 0.6, () => {
          this.popup(ex, ey - 0.9, "+" + this.fmt(total), CSS_COLOURS[colour], n >= 8);
          if (comet) this.call("KABOOM!", "great");
          else if (n >= 14) this.call(L("ALBATROSS!", "ALBATROSS!"), "great");
          else if (n >= 9) this.call(L("EAGLE!", "EAGLE!"), "great");
          else if (n >= 6) this.call(L("BIRDIE!", "BIRDIE!"), "good");
          else if (mult >= 3) this.call(L("SVIT ×", "STREAK ×") + mult, "good");
          // a rocket or two over the lake for the best of them
          if (n >= 12) for (let i = 0; i < 2; i++) this.rocket(0.1 + i * 0.25);
        });
        if (n >= 8) this.shake = Math.min(1, this.shake + 0.35);
        resolve = popEnd + (landing.dropped.length > 0 ? 0.5 : 0.22);
        this.ctx.reward?.({ hit: true });
      } else {
        this.streak = 0;
        this.ctx.audio.bubbleStick();
        this.ring(ex, ey, this.colours[colour], 0.5, 1.1, 0.25);
      }
    }
    this.score += total;
    this.refreshHud();
    this.publishStats();
    this.setPhase("resolve");
    this.phaseT = -resolve; // (counts up to nought, then waits for the last falling bubble)
    this.refreshTargets();
  }

  private publishStats(): void {
    const s = this.lastShot;
    if (!s) return;
    this.ctx.showStats({
      shotLabel: L("Slag ", "Shot ") + this.shotNo,
      measured: s.measured,
      distanceM: s.distanceM,
      ballSpeedMs: s.ballSpeedMs,
      launchAngleDeg: s.launchAngleDeg,
      scoreLabel: L("Poäng", "Score"),
      scoreValue: String(this.score),
    });
  }

  /** `fromX`, `fromY`: where a comet struck (the bubble's glass is thrown away from there); null for a plain pop. */
  private popOrb(p: Popped, step: number, fromX: number | null = null, fromY = 0): void {
    const idx = cellIndex(p.r, p.c);
    const orb = this.orbs[idx];
    if (!orb) return;
    this.orbs[idx] = null;
    let ax = 0;
    let ay = 0;
    if (fromX !== null) {
      const dx = orb.x - fromX;
      const dy = orb.y - fromY;
      const d = Math.hypot(dx, dy) || 1;
      ax = (dx / d) * 9;
      ay = (dy / d) * 9;
    }
    this.loose.push({ kind: "pop", colour: orb.colour, x: orb.x + orb.ox, y: orb.y + orb.oy, z: BUBBLE_Z, vx: 0, vy: 0, vz: 0, bounces: 0, delay: 0, t: 0, step, scale: 1, ax, ay });
    this.ctx.audio.bubblePop(step);
  }

  private dropOrb(p: Popped, i: number): void {
    const idx = cellIndex(p.r, p.c);
    const orb = this.orbs[idx];
    if (!orb) return;
    this.orbs[idx] = null;
    this.loose.push({
      kind: "fall",
      colour: orb.colour,
      x: orb.x + orb.ox,
      y: orb.y + orb.oy,
      z: BUBBLE_Z,
      vx: (Math.random() - 0.5) * 3.2 + orb.x * 0.12,
      vy: 2.2 + Math.random() * 2.4,
      // (out from the pane as they fall: they come down on the pier in front of the board)
      vz: 0.5 + Math.random() * 2.4,
      bounces: 0,
      delay: 0,
      t: 0,
      step: i,
      scale: 1,
      ax: 0,
      ay: 0,
    });
  }

  private afterShot(): void {
    if (countBubbles(this.cells) === 0) {
      this.levelClear();
      return;
    }
    if (this.shotsLeft <= 0) {
      this.gameOver();
      return;
    }
    const present = new Set<number>();
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] !== EMPTY) present.add(this.cells[i]);
    if (cometDue(this.streak, present.size > 0 ? countBubbles(this.cells) : 0)) {
      // a run of popping shots, or the last few bubbles: a comet takes the launcher, and the bubble that waited goes on waiting
      this.current = COMET;
      if (!present.has(this.next)) this.next = nextColour(this.cells, this.rand);
      // (announced when it is won; the last bubbles bring one every time, quietly)
      if (cometDue(this.streak)) this.call(L("KOMET!", "COMET!"), "great", L("spränger allt den träffar", "bursts all it strikes"));
      this.ctx.audio.sparkle();
      this.stage.flash(0, 0.6, 2.6, this.colours[COMET], 160);
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 1.5 + Math.random() * 5;
        this.sparks.emit(Math.cos(a) * 0.5, Math.sin(a) * 0.5, BUBBLE_Z + 0.4, Math.cos(a) * s, Math.sin(a) * s + 1, Math.random() * 2, i % 2 ? this.gold : this.white, i % 4 === 0 ? 0.6 : 0.25, 0.5 + Math.random() * 0.5, i % 4 === 0 ? 1 : 0, 2, 2);
      }
    } else {
      // the bubble that waited steps up; a new one takes its place (only colours still on the board)
      this.current = present.has(this.next) ? this.next : nextColour(this.cells, this.rand);
      this.next = nextColour(this.cells, this.rand, this.current);
    }
    this.cupT = 0;
    this.setPhase("ready");
    this.refreshTargets();
    this.refreshHud();
    this.findTip();
    this.readyHint();
  }

  /** A rocket goes up over the lake behind the board and bursts in the sky (and in the water's mirror). */
  private rocket(delay: number): void {
    this.later(delay, () => {
      const side = Math.random() < 0.5 ? -1 : 1;
      // (most go up beside the board, where the whole burst is seen; some behind its glass)
      const x = Math.random() < 0.7 ? side * (25 + Math.random() * 15) : side * Math.random() * 16;
      this.rockets.push({ x, y: LAKE_Y + 0.5, z: -(30 + Math.random() * 16), vy: 27 + Math.random() * 6, fuse: 0.75 + Math.random() * 0.3, colour: Math.floor(Math.random() * COLOR_COUNT) });
    });
  }

  private updateSky(dt: number, real: number): void {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.y += r.vy * dt;
      r.vy -= 9 * dt;
      r.fuse -= dt;
      for (const mirror of [0, 10]) this.sparks.emit(r.x + (Math.random() - 0.5) * 0.3, r.y, r.z, (Math.random() - 0.5) * 0.8, -2, 0, this.gold, 0.5, 0.45, mirror, 0, 0);
      if (r.fuse > 0) continue;
      this.rockets.splice(i, 1);
      const col = this.colours[r.colour];
      for (let k = 0; k < 96; k++) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const q = Math.sqrt(1 - u * u);
        const sp = 12 + Math.random() * 6;
        const star = k % 5 === 0 ? 1 : 0;
        const c = k % 7 === 0 ? this.white : col;
        const size = star ? 2.4 : 1.1 + Math.random() * 0.6;
        const life = 1.3 + Math.random() * 0.9;
        for (const mirror of [0, 10]) this.sparks.emit(r.x, r.y, r.z, q * Math.cos(a) * sp, u * sp, q * Math.sin(a) * sp * 0.4, c, size, life, star + mirror, 3.2, 1.3);
      }
      for (const mirror of [0, 10]) this.sparks.emit(r.x, r.y, r.z, 0, 0, 0, col, 14, 0.3, mirror, 0, 0);
      this.energy = Math.min(2, this.energy + 0.15);
      this.tintTarget.copy(col);
      if (this.clock - this.soundAt > 0.1) {
        this.soundAt = this.clock;
        this.ctx.audio.sparkle();
      }
    }
    // a shooting star now and then
    this.meteorT -= real;
    if (this.meteorT <= 0) {
      this.meteorT = 7 + Math.random() * 9;
      const dir = Math.random() < 0.5 ? -1 : 1;
      this.meteors.push({ x: -dir * (8 + Math.random() * 34), y: 26 + Math.random() * 12, z: -72, vx: dir * (46 + Math.random() * 20), vy: -(14 + Math.random() * 10), life: 0.55 + Math.random() * 0.3 });
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.life -= real;
      m.x += m.vx * real;
      m.y += m.vy * real;
      for (const mirror of [0, 10]) {
        this.sparks.emit(m.x, m.y, m.z, -m.vx * 0.04, -m.vy * 0.04, 0, this.white, 0.9, 0.5, mirror, 0, 0);
        this.sparks.emit(m.x, m.y, m.z, 0, 0, 0, this.white, 1.9, 0.09, 1 + mirror, 0, 0);
      }
      if (m.life <= 0) this.meteors.splice(i, 1);
    }
  }

  private saveBest(): void {
    if (this.score <= this.best) return;
    this.best = this.score;
    try {
      window.localStorage.setItem(BEST_KEY, String(this.best));
    } catch {
      // ignore storage restrictions
    }
  }

  private levelClear(): void {
    const bonus = POINTS_CLEAR + this.shotsLeft * POINTS_SHOT_LEFT;
    const stars = levelStars(true, this.shotsLeft, this.spec.shots, 0, this.bubblesAtStart);
    this.score += bonus;
    this.saveBest();
    this.publishStats();
    this.setPhase("clear");
    this.refreshTargets();
    this.refreshHud(true);
    this.ctx.audio.podiumFanfare();
    this.ctx.reward?.({ coins: 2 + stars, hit: true });
    this.ctx.setHint(L("Brädet är rensat!", "The board is cleared!"));
    const starHtml = [0, 1, 2].map((i) => `<i class="${i < stars ? "on" : ""}" style="--i:${i}">★</i>`).join("");
    this.showCard(
      `<h2>${L("I HÅL!", "IN THE HOLE!")}</h2><div class="bub-stars">${starHtml}</div>` +
        `<p class="bub-sub" style="letter-spacing:0.34em;font-weight:900;color:#ffd98a">${stars >= 3 ? "EAGLE" : stars === 2 ? "BIRDIE" : "PAR"}</p>` +
        `<p class="bub-bonus">+${this.fmt(bonus)}</p>` +
        `<p class="bub-sub">${this.shotsLeft} ${L("bollar kvar", "balls left")} × ${POINTS_SHOT_LEFT} + ${POINTS_CLEAR}</p>`,
      "win",
    );
    // the sky ablaze: rockets over the lake, bursts of glass over the empty board
    this.celebrate = 3.4;
    for (let i = 0; i < 9; i++) this.rocket(0.1 + i * 0.32 + Math.random() * 0.1);
    for (let i = 0; i < 5; i++) {
      this.later(0.2 + i * 0.5, () => {
        const x = (Math.random() - 0.5) * 10;
        const y = 4 + Math.random() * 6.5;
        const colour = Math.floor(Math.random() * this.spec.colours);
        this.burst(x, y, colour, 2.0);
        this.stage.flash(x, y, 3, this.colours[colour], 120);
      });
    }
    this.later(3.6, () => this.startLevel(this.level + 1));
  }

  private gameOver(): void {
    const left = countBubbles(this.cells);
    const stars = levelStars(false, 0, this.spec.shots, left, this.bubblesAtStart);
    const record = this.score > this.best && this.score > 0;
    this.saveBest();
    this.setPhase("over");
    this.refreshTargets();
    this.refreshHud(true);
    this.ctx.audio.retry();
    if (stars > 0) this.ctx.reward?.({ coins: 1 });
    this.ctx.setHint(L("Nästa omgång startar automatiskt", "Next round starts automatically"));
    this.showCard(
      `<h2>${L("SLUT PÅ BOLLAR", "OUT OF BALLS")}</h2>` +
        `<p class="bub-final">${this.fmt(this.score)}</p>` +
        `<p class="bub-sub">${record ? L("Nytt rekord! · ", "New record! · ") : ""}${L("Hål ", "Hole ")}${this.level} · ${left} ${L("bubblor kvar", "bubbles left")}</p>` +
        `<p class="bub-again">${L("Nästa omgång startar automatiskt", "Next round starts automatically")}</p>`,
      "over",
    );
  }

  // ------------------------------------------------------------------------------------------
  // Every frame

  update(rawDt: number): void {
    const real = Math.min(0.05, Math.max(0, rawDt));
    // the game's time: slow for a moment when something big happens, then back
    if (this.slowT > 0) this.slowT -= real;
    else this.slowTo = 1;
    const want = this.slowT > 0 ? this.slowTo : 1;
    this.timeScale += (want - this.timeScale) * Math.min(1, real * (want < this.timeScale ? 28 : 5));
    const dt = real * this.timeScale;
    this.clock += real;
    this.time += dt;
    this.phaseT += dt;
    if (this.phase === "over" && this.phaseT >= 3) { this.restart(); return; }
    this.stage.update(real, this.clock);
    this.bubbleMat.uniforms.uTime.value = this.clock;

    if (this.pending.length > 0) {
      const due = this.pending.filter((p) => p.at <= this.time);
      if (due.length > 0) {
        this.pending = this.pending.filter((p) => p.at > this.time);
        due.sort((p, q) => p.at - q.at).forEach((p) => p.fn());
      }
    }

    if (this.phase === "intro" && this.phaseT > 1.55) {
      this.setPhase("ready");
      this.findTip();
      this.readyHint();
    }
    if (this.phase === "roll") this.updateRoll(dt);
    if (this.phase === "flight") this.updateFlight(dt);
    if (this.phase === "resolve" && this.phaseT >= 0 && this.loose.length === 0) this.afterShot();
    if (this.cupT < 1) this.cupT = Math.min(1, this.cupT + dt / 0.32);

    this.updateOrbs(dt);
    this.updateLoose(dt);
    this.shards.update(dt, DECK_Y + 0.06, BUBBLE_Z - 0.3, HALF_W - 0.1);
    this.updateSky(dt, real);
    this.sparks.update(dt);
    for (const r of this.rings) {
      if (r.t >= r.life) {
        r.mesh.visible = false;
        continue;
      }
      r.t += dt;
      const k = Math.min(1, r.t / r.life);
      const e = 1 - (1 - k) ** 3;
      r.mesh.scale.setScalar(r.from + (r.to - r.from) * e);
      r.mat.opacity = (1 - k) ** 1.5 * 0.7;
    }
    if (this.launchFlash) this.launchFlash.material.opacity = Math.max(0, this.launchFlash.material.opacity - dt * 5);
    // fireflies over the greens and the pond behind the board, and motes of pollen drifting close to the eye
    this.flyT += real;
    while (this.flyT > 0.17) {
      this.flyT -= 0.17;
      this.emitFirefly(6 + Math.random() * 5);
    }
    this.moteT += real;
    while (this.moteT > 0.45) {
      this.moteT -= 0.45;
      const z = 6 + Math.random() * 8;
      const reach = (this.camD - z) * 0.42 * this.camera.aspect;
      this.sparks.emit((Math.random() - 0.5) * 2.2 * reach, this.camY - (this.camD - z) * 0.3 + Math.random() * (this.camD - z) * 0.6, z, 0.25 + Math.random() * 0.3, 0.15 + Math.random() * 0.25, 0, this.mote, 0.3 + Math.random() * 0.3, 9, 0, 0, 0);
    }
    // the northern lights: calm at rest, livelier with a run of popping shots, ablaze when a level is cleared
    this.celebrate = Math.max(0, this.celebrate - real);
    const rest = Math.min(0.55, Math.max(0, this.streak) * 0.11) + (this.celebrate > 0 ? 1.5 : 0);
    this.energy += (rest - this.energy) * (1 - Math.exp(-real * 1.3));
    this.stage.uniforms.uEnergy.value = this.energy;
    this.stage.uniforms.uTint.value.lerp(this.tintTarget, Math.min(1, real * 3));

    this.updateAim(real);
    this.writeInstances();
    this.updateCamera(real);

    // the score counts up to what it is
    if (this.shownScore !== this.score) {
      const diff = this.score - this.shownScore;
      this.shownScore = Math.abs(diff) < 2 ? this.score : this.shownScore + Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, real * 9)));
    }
    this.refreshHud();
    this.panelBalls.update(real);
    this.panelScore.update(real);
    // the last rows before the line: it reddens
    let lowest = 0;
    for (const o of this.orbs) if (o && o.r > lowest) lowest = o.r;
    const danger = THREE.MathUtils.clamp((lowest - (MAX_ROWS - 4)) / 3, 0, 1);
    const u = this.stage.backplate.uniforms.uDanger;
    u.value += (danger - u.value) * Math.min(1, real * 4);
    this.layoutHud();
  }

  private updateRoll(dt: number): void {
    this.rollT += dt;
    const t = Math.min(1, this.rollT / this.rollTime);
    // (the lane starts well in front of the screen: the ball is picked up where it comes into view)
    const p = this.stage.lanePoint(0.36 + 0.64 * t, this.tmpV, 0.34);
    // it comes in from where it was struck and gathers to the middle of the lane
    const sway = (this.golfBall.userData.sway as number) ?? 0;
    p.x = sway * 3.2 * (1 - t) ** 1.6;
    this.golfBall.position.copy(p);
    this.golfBall.rotation.x -= dt * 38;
    this.golfBall.rotation.z = sway;
    this.ballShadow.position.set(p.x, DECK_Y + 0.07, Math.max(0.7, p.z));
    (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = 0.42 * Math.max(0, 1 - (p.y - DECK_Y) / 1.3);
    for (let k = 0; k < 2; k++) this.sparks.emit(p.x + (Math.random() - 0.5) * 0.3, p.y - 0.1, p.z + 0.25 + k * 0.4, (Math.random() - 0.5) * 1.5, 0.5 + Math.random(), 2 + Math.random() * 3, k ? this.white : this.colours[this.shotColour], k ? 0.16 : 0.34, 0.28 + Math.random() * 0.15, k, 2, 2);
    if (t >= 1) this.launch();
  }

  private updateFlight(dt: number): void {
    const trace = this.trace;
    if (!trace) return;
    const prevS = this.shotS;
    this.shotS = Math.min(trace.length, this.shotS + this.shotSpeed * dt);
    // off a wall on the way?
    let acc = 0;
    for (let i = 1; i < trace.points.length - 1; i++) {
      acc += Math.hypot(trace.points[i].x - trace.points[i - 1].x, trace.points[i].d - trace.points[i - 1].d);
      if (i >= this.shotSeg && acc > prevS - 1e-6 && acc <= this.shotS) {
        this.shotSeg = i + 1;
        const wp = trace.points[i];
        const side = wp.x < 0 ? 0 : 1;
        this.stage.wallGlow[side].opacity = 1;
        this.ctx.audio.bounce(0.55);
        const wy = TOP_Y - wp.d;
        const col = this.colours[this.shotColour];
        for (let k = 0; k < 14; k++) {
          this.sparks.emit(wp.x + (side ? 0.45 : -0.45), wy, BUBBLE_Z + 0.2, (side ? -1 : 1) * (1 + Math.random() * 5), (Math.random() - 0.3) * 6, Math.random() * 2, k % 2 ? col : this.white, 0.16 + Math.random() * 0.14, 0.3 + Math.random() * 0.25, k % 5 === 0 ? 1 : 0, 6, 2);
        }
        this.ring(wp.x + (side ? 0.4 : -0.4), wy, col, 0.3, 1.3, 0.28);
        this.shake = Math.min(1, this.shake + 0.12);
      }
    }
    const p = pointOnTrace(trace, this.shotS, this.tmpP);
    this.shotPos.set(p.x, TOP_Y - p.d, BUBBLE_Z);
    // a tail of light: a soft glow in the bubble's colour, glints in it; the comet trails fire
    const col = this.colours[this.shotColour];
    this.sparks.emit(this.shotPos.x, this.shotPos.y, BUBBLE_Z - 0.2, 0, 0, 0, col, 1.5, 0.22, 0, 0, 0);
    if (this.shotColour === COMET) {
      this.sparks.emit(this.shotPos.x, this.shotPos.y, BUBBLE_Z + 0.3, 0, 0, 0, this.gold, 3.4, 0.16, 0, 0, 0);
      for (let k = 0; k < 6; k++) {
        this.sparks.emit(this.shotPos.x + (Math.random() - 0.5) * 0.6, this.shotPos.y + (Math.random() - 0.5) * 0.6, BUBBLE_Z + 0.1, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3 - 1.5, Math.random() * 1.5, k % 3 === 0 ? this.white : k % 3 === 1 ? this.gold : col, 0.3 + Math.random() * 0.4, 0.35 + Math.random() * 0.4, k === 0 ? 1 : 0, -2, 1.2);
      }
      if (Math.random() < 0.5) this.shatter(this.shotPos.x, this.shotPos.y, BUBBLE_Z, COMET, 1, 2.5);
    }
    for (let k = 0; k < 3; k++) {
      this.sparks.emit(this.shotPos.x + (Math.random() - 0.5) * 0.45, this.shotPos.y + (Math.random() - 0.5) * 0.45, BUBBLE_Z - 0.1, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, 0, k === 0 ? this.white : col, k === 0 ? 0.3 : 0.4, 0.32 + Math.random() * 0.25, k === 0 ? 1 : 0, 0, 1.5);
    }
    if (this.shotS >= trace.length) this.land();
  }

  private updateOrbs(dt: number): void {
    const k = 190;
    const damp = 13;
    for (const o of this.orbs) {
      if (!o) continue;
      if (o.age < 0.6) {
        const was = o.age;
        o.age += dt;
        if (was < 0 && o.age >= 0 && (o.r + o.c) % 9 === 0) this.ctx.audio.bubblePop(o.r);
      }
      o.vx += (-k * o.ox - damp * o.vx) * dt;
      o.vy += (-k * o.oy - damp * o.vy) * dt;
      o.ox += o.vx * dt;
      o.oy += o.vy * dt;
      if (o.flash > 0) o.flash = Math.max(0, o.flash - dt * 3.2);
    }
  }

  private updateLoose(dt: number): void {
    const floor = DECK_Y + 0.5;
    const wall = HALF_W - 0.5;
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const b = this.loose[i];
      b.t += dt;
      if (b.kind === "pop") {
        // it swells, flashes and breaks
        const k = b.t / 0.1;
        b.scale = 1 + 0.32 * Math.min(1, k);
        if (k >= 1) {
          this.burst(b.x, b.y, b.colour, 1, b.step % 2 === 0, BUBBLE_Z, b.ax, b.ay);
          this.loose.splice(i, 1);
        }
        continue;
      }
      // a bubble that hung from the burst ones: it falls, out from the pane, and breaks on the pier
      b.vy -= 30 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.z < 1.4) {
        if (b.x < -wall) {
          b.x = -wall;
          b.vx = Math.abs(b.vx) * 0.6;
        } else if (b.x > wall) {
          b.x = wall;
          b.vx = -Math.abs(b.vx) * 0.6;
        }
      }
      if (b.y > floor) continue;
      const hit = -b.vy;
      if (b.bounces === 0 && hit > 7 && b.step % 5 < 2) {
        // some bounce once, on towards the eye
        b.y = floor;
        b.vy = hit * 0.44;
        b.vx *= 0.8;
        b.vz += 2.2 + Math.random() * 3;
        b.bounces = 1;
        this.ctx.audio.bounce(0.45);
        for (let k = 0; k < 6; k++) this.sparks.emit(b.x, floor - 0.4, b.z, (Math.random() - 0.5) * 5, 1 + Math.random() * 3, (Math.random() - 0.5) * 3, this.white, 0.2, 0.3, k % 3 === 0 ? 1 : 0, 9, 2);
        continue;
      }
      this.burst(b.x, floor, b.colour, 1.3, true, b.z);
      this.stage.flash(b.x, floor + 0.6, b.z + 1.2, this.colours[b.colour], 34);
      this.shake = Math.min(1, this.shake + 0.05);
      this.loose.splice(i, 1);
    }
  }

  private updateAim(dt: number): void {
    const ready = this.phase === "ready";
    const hovering = ready && this.hoverAngle !== null && this.time - this.hoverAt < 5;
    // with no pointer aiming, the Barn profile is shown where a good shot goes (after a moment's thought)
    const tipping = ready && !hovering && this.tipAngle !== null && this.phaseT > 1.2;
    const shown = hovering ? this.hoverAngle : tipping ? this.tipAngle : null;
    if (shown !== null) this.guideAngle = shown;
    this.guideAlpha += ((shown !== null ? (hovering ? 1 : 0.6) : 0) - this.guideAlpha) * Math.min(1, dt * (shown !== null ? 5 : 12));
    const target = ready ? (hovering && this.hoverAngle !== null ? this.hoverAngle : 0) : this.aimAngle;
    this.needleAngle += (target - this.needleAngle) * Math.min(1, dt * 14);
    this.stage.needle.rotation.z = -this.needleAngle;
    const ghostMat = this.ghost.material as THREE.MeshBasicMaterial;
    if (this.guideAlpha < 0.02) {
      this.guide.count = 0;
      ghostMat.opacity = 0;
      return;
    }
    const trace = traceShot(this.cells, this.guideAngle);
    const col = this.colours[this.current];
    const gap = 0.62;
    const march = (this.time * 2.4) % gap;
    let n = 0;
    const colours = this.guide.instanceColor as THREE.InstancedBufferAttribute;
    for (let s = 1.0 + march; s < trace.length - 0.5 && n < 64; s += gap) {
      const p = pointOnTrace(trace, s, this.tmpP);
      const fade = this.guideAlpha * Math.min(1, (s - 0.8) * 1.5) * (0.5 + 0.5 * Math.min(1, (trace.length - s) / 2));
      const size = 0.75 + 0.5 * Math.min(1, s / trace.length);
      this.tmpM.makeScale(size, size, 1).setPosition(p.x, TOP_Y - p.d, BUBBLE_Z - 0.05);
      this.guide.setMatrixAt(n, this.tmpM);
      colours.setXYZ(n, (0.5 + 0.5 * col.r) * fade, (0.5 + 0.5 * col.g) * fade, (0.5 + 0.5 * col.b) * fade);
      n++;
    }
    this.guide.count = n;
    this.guide.instanceMatrix.needsUpdate = true;
    colours.needsUpdate = true;
    if (trace.cell) {
      this.ghost.position.set(cellX(trace.cell.r, trace.cell.c), TOP_Y - cellD(trace.cell.r), BUBBLE_Z + 0.1);
      ghostMat.color.copy(col).lerp(this.white, 0.4);
      ghostMat.opacity = this.guideAlpha * (0.65 + 0.3 * Math.sin(this.time * 6));
    } else ghostMat.opacity = 0;
  }

  private setInstance(i: number, x: number, y: number, z: number, sx: number, sy: number, colour: number, flash: number, glow: number, phase: number): void {
    this.tmpM.makeScale(sx, sy, Math.min(sx, sy)).setPosition(x, y, z);
    this.mesh.setMatrixAt(i, this.tmpM);
    const c = this.colours[colour] ?? this.white;
    this.aColor[i * 3] = c.r;
    this.aColor[i * 3 + 1] = c.g;
    this.aColor[i * 3 + 2] = c.b;
    // (the comet has no emblem: the shader takes an icon below nought as fire)
    this.aMisc[i * 4] = colour === COMET ? -1 : colour;
    this.aMisc[i * 4 + 1] = flash;
    this.aMisc[i * 4 + 2] = glow;
    this.aMisc[i * 4 + 3] = phase;
    // its shadow on the glass behind, and the light it throws there
    this.tmpM.makeScale(sx, sy, 1).setPosition(x + 0.13, y - 0.17, 0.03);
    this.shadows.setMatrixAt(i, this.tmpM);
    const hs = Math.max(sx, sy) * (colour === COMET ? 1.7 : 1);
    this.tmpM.makeScale(hs, hs, 1).setPosition(x, y, 0.05);
    this.halos.setMatrixAt(i, this.tmpM);
    const k = (colour === COMET ? 1.3 : 1) + flash * 2;
    (this.halos.instanceColor as THREE.InstancedBufferAttribute).setXYZ(i, c.r * k, c.g * k, c.b * k);
  }

  private writeInstances(): void {
    let i = 0;
    const showTargets = this.phase === "ready" || this.phase === "intro";
    for (const o of this.orbs) {
      if (!o || i >= MAX_INSTANCES - 4) continue;
      if (o.age < 0) continue;
      const grow = o.age < 0.4 ? easeOutBack(o.age / 0.4) : 1;
      // a slow breath through the whole cluster
      const bob = Math.sin(this.clock * 1.25 + o.x * 0.55 + o.y * 0.4) * 0.012;
      const stretch = Math.min(0.16, Math.hypot(o.vx, o.vy) * 0.012);
      const glow = showTargets && this.targets[cellIndex(o.r, o.c)] ? 1 : 0;
      // (the bubbles the ball in play would pop swell a little, a wave running through the patch)
      const swell = grow * (1 + glow * 0.028 * Math.sin(this.clock * 4.2 - (o.x + o.y) * 0.7));
      this.setInstance(i++, o.x + o.ox, o.y + o.oy + bob, BUBBLE_Z, swell * (1 - stretch * 0.5), swell * (1 + stretch * 0.5), o.colour, o.flash, glow, o.x + o.y);
    }
    for (const b of this.loose) {
      if (i >= MAX_INSTANCES - 4) break;
      const flash = b.kind === "pop" ? Math.min(1, b.t / 0.1) * 0.6 : 0;
      const squash = b.kind === "fall" ? Math.min(0.12, Math.abs(b.vy) * 0.006) : 0;
      this.setInstance(i++, b.x, b.y, b.z, b.scale * (1 - squash), b.scale * (1 + squash), b.colour, flash, 0, 0);
    }
    // the bubble in the launcher, and the one waiting beside it
    const over = this.phase === "over" || this.phase === "clear";
    const slotX = NEXT_X;
    const slotY = NEXT_Y;
    if (!over) {
      if (this.phase === "ready" || this.phase === "intro") {
        const t = this.cupT;
        const e = 1 - (1 - t) ** 3;
        const x = slotX * (1 - e);
        const y = slotY * (1 - e) + Math.sin(Math.PI * t) * 0.9;
        const s = 0.74 + 0.26 * e;
        const breathe = t >= 1 ? 1 + 0.035 * Math.sin(this.clock * 3.1) : 1;
        if (this.current === COMET) {
          // the comet kindles in the launcher; the bubble that waited stays where it is
          const k = easeOutBack(t) * (1.06 + 0.05 * Math.sin(this.clock * 9));
          this.setInstance(i++, 0, Math.sin(this.clock * 2.2) * 0.03, BUBBLE_Z, k, k, COMET, 0, 0, this.clock * 0.3);
          this.setInstance(i++, slotX, slotY, BUBBLE_Z, 0.74, 0.74, this.next, 0, 0, 0);
          if (Math.random() < 0.6) this.sparks.emit((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.5, BUBBLE_Z + 0.5, (Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 2.5, 0, Math.random() < 0.5 ? this.gold : this.white, 0.22 + Math.random() * 0.2, 0.5 + Math.random() * 0.4, Math.random() < 0.2 ? 1 : 0, -1.5, 1);
        } else {
          this.setInstance(i++, x, y + (t >= 1 ? Math.sin(this.clock * 2.2) * 0.03 : 0), BUBBLE_Z, s * breathe, s * breathe, this.current, 0, t >= 1 ? 0.5 : 0, 0);
          const grow = easeOutBack(Math.max(0, (t - 0.35) / 0.65));
          this.setInstance(i++, slotX, slotY, BUBBLE_Z, 0.74 * grow, 0.74 * grow, this.next, 0, 0, 0);
        }
      } else {
        this.setInstance(i++, slotX, slotY, BUBBLE_Z, 0.74, 0.74, this.next, 0, 0, 0);
        if (this.phase === "roll") {
          // it trembles as the ball comes
          const k = Math.min(1, this.rollT / this.rollTime);
          this.setInstance(i++, 0, 0.04 * Math.sin(this.clock * 60) * k, BUBBLE_Z, 1 + 0.05 * k, 1 - 0.05 * k, this.current, 0, 0.6, 0);
        } else if (this.phase === "flight" && this.trace) {
          this.setInstance(i++, this.shotPos.x, this.shotPos.y, this.shotPos.z, 1, 1, this.shotColour, 0, 0.35, 0);
        }
      }
    }
    this.mesh.count = i;
    this.shadows.count = i;
    this.halos.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.halos.instanceMatrix.needsUpdate = true;
    (this.halos.instanceColor as THREE.InstancedBufferAttribute).needsUpdate = true;
    const g = this.mesh.geometry;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aMisc.needsUpdate = true;
  }

  /** `dt` in real time: the camera is never slowed. */
  private updateCamera(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.punch = Math.max(0, this.punch - dt * 4.5);
    this.focusAmt = Math.max(0, this.focusAmt - dt * 1.05);
    const amp = this.shake * this.shake * 0.28;
    const sx = Math.sin(this.clock * 47) * amp + Math.sin(this.clock * 0.17) * 0.22;
    const sy = Math.cos(this.clock * 61) * amp * 0.8 + Math.sin(this.clock * 0.11) * 0.06;
    // a level opens with the camera sweeping in from low on the left
    this.dolly = Math.max(0, this.dolly - dt * 0.72);
    const ease = this.dolly * this.dolly * (3 - 2 * this.dolly);
    // it leans in towards a big burst, and crouches a little as the ball comes up the lane
    const f = this.focusAmt * this.focusAmt * (3 - 2 * this.focusAmt);
    const crouch = this.phase === "roll" ? Math.min(1, this.rollT / this.rollTime) : 0;
    const fy = this.focusY - this.camY;
    this.camera.position.set(
      sx + this.focusX * 0.24 * f - 5.2 * ease,
      this.camY + sy + fy * 0.22 * f - 1.3 * ease - 0.16 * crouch,
      this.camD - this.punch * 0.12 + 4.6 * ease - 2.6 * f - 0.3 * crouch,
    );
    this.camera.lookAt(sx * 0.35 + this.focusX * 0.3 * f - 0.6 * ease, this.camY + sy * 0.35 + fy * 0.28 * f + 0.4 * ease, 0);
    this.camera.rotateZ(0.045 * ease);
    this.camera.updateMatrixWorld();
    // where the far shore of the lake meets the sky, for the sky's own gradient and the lake's mirror
    this.tmpV.set(0, LAKE_Y, -79).project(this.camera);
    this.stage.uniforms.uHorizon.value = THREE.MathUtils.clamp(this.tmpV.y * 0.5 + 0.5, 0.05, 0.9);
  }

  resize(width: number, height: number): void {
    this.viewW = Math.max(1, width);
    this.viewH = Math.max(1, height);
    const aspect = this.viewW / this.viewH;
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    // tall enough for the whole board with a strip of pier below it, wide enough for the frame
    const span = VIEW_TOP - DECK_Y;
    const halfH = Math.max(span / (1 - VIEW_DECK_NDC), (HALF_W + 1.5) / aspect);
    this.camD = halfH / tan;
    this.camY = VIEW_TOP - halfH;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const buf = this.ctx.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.stage.uniforms.uAspect.value = aspect;
    this.stage.uniforms.uRes.value.set(Math.max(1, buf.x), Math.max(1, buf.y));
    this.sparks.material.uniforms.uPx.value = Math.max(1, buf.y) / (2 * tan);
    this.updateCamera(0);
    this.layoutHud();
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    const canvas = this.ctx.renderer.domElement;
    canvas.removeEventListener("pointermove", this.onMove);
    canvas.removeEventListener("pointerleave", this.onLeave);
    for (const off of this.unsubs) off();
    this.unsubs.length = 0;
    this.pending.length = 0;
    this.hud.remove();
    this.sparks.dispose();
    this.shards.dispose();
    this.panelBalls.dispose();
    this.panelScore.dispose();
    (this.bubbleMat.uniforms.uIcons.value as THREE.Texture | null)?.dispose();
    ((this.shadows.material as THREE.MeshBasicMaterial).map as THREE.Texture | null)?.dispose();
    this.stage.dispose();
    disposeObject3D(this.scene);
    this.ctx.showStats(null);
  }
}
