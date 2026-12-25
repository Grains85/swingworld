// The putting view's drawing on the green: a grid laid over the putting surface, beads that run
// down its lines the way the ground falls (faster where it is steeper), and the line of a read
// putt. Everything is drawn from one survey of the green (puttingRead.ts); nothing here asks the
// course for a height while the game runs.
import * as THREE from "three";
import { surveyAt, surveyToWorld, worldToSurvey, type GreenPoint, type GreenSurvey } from "./puttingRead";

/** How far above the ground as it is drawn the grid lies (m). */
const LIFT_M = 0.025;
/** The grid leaves the ball clear: nothing is drawn within the first of these (m) of it, all of it beyond the second. */
const BALL_CLEAR_M = [0.16, 0.42] as const;
/** A bead lives this long (s), then starts again from its place on the grid. */
const BEAD_LIFE_S = 2.6;
/** Speed of a bead per unit of slope (m/s for a rise of 1 in 1), and its limit (m/s). */
const BEAD_SPEED = 15;
const BEAD_MAX_MS = 1.5;

const GRID_VERT = /* glsl */ `
attribute vec2 aGrid;
attribute float aSteep;
attribute float aEdge;
varying vec2 vGrid;
varying float vSteep;
varying float vEdge;
varying vec2 vWorld;
void main() {
  vGrid = aGrid;
  vSteep = aSteep;
  vEdge = aEdge;
  vWorld = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** The colour of a slope: pale on level ground, through yellow and orange to red where a ball will hardly stop. */
const SLOPE_RAMP = /* glsl */ `
vec3 slopeColor(float steep) {
  float pct = steep * 100.0;
  vec3 c = mix(vec3(0.80, 0.93, 1.0), vec3(1.0, 0.86, 0.22), smoothstep(1.2, 3.0, pct));
  c = mix(c, vec3(1.0, 0.42, 0.08), smoothstep(3.2, 5.4, pct));
  return mix(c, vec3(1.0, 0.10, 0.07), smoothstep(5.8, 8.5, pct));
}`;

const GRID_FRAG = /* glsl */ `
uniform float uOpacity;
uniform float uLine;
uniform vec2 uBall;
uniform vec2 uClear;
varying vec2 vGrid;
varying float vSteep;
varying float vEdge;
varying vec2 vWorld;
${SLOPE_RAMP}
void main() {
  // one line a metre, of constant width on the ground; where a line is finer than a pixel it is
  // drawn a pixel wide and that much fainter, so the far side of the green does not shimmer
  vec2 deriv = max(fwidth(vGrid), vec2(1e-5));
  vec2 width = clamp(vec2(uLine), deriv, vec2(0.5));
  vec2 aa = deriv * 1.5;
  vec2 g = 1.0 - abs(fract(vGrid) * 2.0 - 1.0);
  vec2 l = smoothstep(width + aa, width - aa, g) * clamp(vec2(uLine) / width, 0.0, 1.0);
  float line = mix(l.x, 1.0, l.y);
  // only on the putting surface, dying out over its edge
  float a = line * (1.0 - smoothstep(-0.25, 0.45, vEdge)) * uOpacity;
  // (the ball is smaller than the grid's height above the ground: the lines stop short of it)
  a *= smoothstep(uClear.x, uClear.y, distance(vWorld, uBall));
  if (a < 0.004) discard;
  gl_FragColor = vec4(slopeColor(vSteep), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BEAD_VERT = /* glsl */ `
attribute float aAlpha;
attribute float aSteep;
uniform float uPx;
uniform float uSize;
varying float vAlpha;
varying float vSteep;
void main() {
  vAlpha = aAlpha;
  vSteep = aSteep;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * uPx / max(0.1, -mv.z), 2.0, 22.0);
}`;

const BEAD_FRAG = /* glsl */ `
uniform float uOpacity;
varying float vAlpha;
varying float vSteep;
${SLOPE_RAMP}
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.32, d) * vAlpha * uOpacity;
  if (a < 0.01) discard;
  // a bright heart in the colour of the slope it runs on
  vec3 c = mix(slopeColor(vSteep), vec3(1.0), smoothstep(0.3, 0.0, d) * 0.75);
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const PATH_VERT = /* glsl */ `
attribute float aAlong;
attribute float aAcross;
varying float vAlong;
varying float vAcross;
void main() {
  vAlong = aAlong;
  vAcross = aAcross;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const PATH_FRAG = /* glsl */ `
uniform float uOpacity;
uniform float uTime;
uniform float uLength;
varying float vAlong;
varying float vAcross;
void main() {
  // dashes that walk from the ball to the cup, soft at the ribbon's edges and at both its ends
  float dash = smoothstep(0.0, 0.08, abs(fract(vAlong * 2.5 - uTime * 1.1) - 0.5) - 0.17);
  float edge = 1.0 - smoothstep(0.55, 1.0, abs(vAcross));
  float ends = smoothstep(0.0, 0.35, vAlong) * (1.0 - smoothstep(uLength - 0.25, uLength, vAlong));
  float a = (0.42 + 0.58 * dash) * edge * ends * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(0.45, 0.95, 1.0), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The height of the ground as a look draws it, at a world x/z. */
export type DrawnGround = (x: number, z: number) => number;

/**
 * The ground as a terrain mesh draws it. The course's height function is exact, but a look draws
 * the hole as a plane of a few hundred quads a side: between its vertices the drawn ground lies a
 * few centimetres above or below the true one, and a grid laid on the true ground was cut off by
 * the drawn one wherever that stood higher. Null for a mesh that is not such a plane.
 */
export function planeMeshGround(mesh: THREE.Mesh): DrawnGround | null {
  const p = (mesh.geometry as THREE.PlaneGeometry).parameters as THREE.PlaneGeometry["parameters"] | undefined;
  const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
  if (mesh.geometry.type !== "PlaneGeometry" || !p || !pos || !p.widthSegments || !p.heightSegments) return null;
  const nx = p.widthSegments;
  const nz = p.heightSegments;
  if (pos.count !== (nx + 1) * (nz + 1)) return null;
  // (a plane laid flat: its rows run along x from -width/2, its first row at -height/2 in z)
  const x0 = mesh.position.x - p.width / 2;
  const z0 = mesh.position.z - p.height / 2;
  const cw = p.width / nx;
  const cd = p.height / nz;
  const y0 = mesh.position.y;
  return (x, z) => {
    const fx = (x - x0) / cw;
    const fz = (z - z0) / cd;
    const ix = Math.max(0, Math.min(nx - 1, Math.floor(fx)));
    const iz = Math.max(0, Math.min(nz - 1, Math.floor(fz)));
    const a = Math.max(0, Math.min(1, fx - ix));
    const b = Math.max(0, Math.min(1, fz - iz));
    const k = iz * (nx + 1) + ix;
    const h00 = pos.getY(k);
    const h10 = pos.getY(k + 1);
    const h01 = pos.getY(k + nx + 1);
    const h11 = pos.getY(k + nx + 2);
    // (each quad is two triangles, split from its (0, 1) corner to its (1, 0) corner)
    return y0 + (a + b <= 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b));
  };
}

const THREAD_VERT = /* glsl */ `
attribute float aAcross;
varying float vAcross;
void main() {
  vAcross = aAcross;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const THREAD_FRAG = /* glsl */ `
uniform float uOpacity;
varying float vAcross;
void main() {
  float a = (1.0 - smoothstep(0.45, 1.0, abs(vAcross))) * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(1.0), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The thread a rolling putt leaves: at most this many points, one to every few centimetres rolled. */
const THREAD_POINTS = 640;
const THREAD_STEP_M = 0.04;
const THREAD_HALF_M = 0.006;
const THREAD_OPACITY = 0.7;
/** Once the putt has stopped the thread stays this long (s), then goes over the last of these (s): as the shot tracer does. */
const THREAD_STAYS_S = 0.7;
const THREAD_GOES_S = 0.8;

type Bead = {
  /** Where it starts each life, in the survey's frame. */
  homeU: number;
  homeV: number;
  u: number;
  v: number;
  /** It runs along the grid line it sits on: 0 a line of constant v (moves in u), 1 a line of constant u. */
  axis: 0 | 1;
  /** Its place in the common clock (s). */
  phase: number;
  age: number;
};

export class PuttingGrid {
  /** What the scene holds: the drawing itself (shown and hidden as the putting view comes and goes) and the shader warm-up. */
  readonly group = new THREE.Group();
  private readonly inner = new THREE.Group();
  /**
   * One unseen triangle (or point) in each of the materials, drawn for two frames when a hole's
   * green is surveyed: the shaders are built then, while the player sizes up the hole, and not in
   * the first frame of the session's first putt.
   */
  private readonly warm = new THREE.Group();
  private warmFrames = 0;
  private readonly gridMat: THREE.ShaderMaterial;
  private readonly beadMat: THREE.ShaderMaterial;
  private readonly pathMat: THREE.ShaderMaterial;
  private gridMesh: THREE.Mesh | null = null;
  private beadPoints: THREE.Points | null = null;
  private pathMesh: THREE.Mesh | null = null;
  /**
   * The thread a rolling putt draws behind it. One ribbon with room for every point from the
   * start, written in place as the ball rolls: its head is the ball in every frame (the shot
   * tracer is rebuilt half a metre at a time, which a putt shows as a line that hops after the ball).
   */
  private readonly threadMat: THREE.ShaderMaterial;
  private readonly threadMesh: THREE.Mesh;
  private readonly threadPos: THREE.BufferAttribute;
  /** Points laid down so far (the last one is the head and moves with the ball). */
  private threadCount = 0;
  private threadLast = new THREE.Vector2();
  /** Seconds left of a finished putt's thread; -1 while the ball rolls. */
  private threadLeft = 0;
  private survey: GreenSurvey | null = null;
  /** Height the grid is laid on at each node of the survey: the true ground, or the drawn one where that stands higher. */
  private laid: Float32Array | null = null;
  private path: number[] | null = null;
  private beads: Bead[] = [];
  private wanted = false;
  private shown = 0;
  private clock = 0;
  private readonly at: GreenPoint = { h: 0, gu: 0, gv: 0, edge: 0, inside: true };
  private readonly size = new THREE.Vector2();

  constructor() {
    const common = { transparent: true, depthWrite: false, toneMapped: true } as const;
    this.gridMat = new THREE.ShaderMaterial({
      ...common,
      vertexShader: GRID_VERT,
      fragmentShader: GRID_FRAG,
      uniforms: {
        uOpacity: { value: 0 },
        uLine: { value: 0.032 },
        uBall: { value: new THREE.Vector2(1e6, 1e6) },
        uClear: { value: new THREE.Vector2(BALL_CLEAR_M[0], BALL_CLEAR_M[1]) },
      },
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.beadMat = new THREE.ShaderMaterial({
      ...common,
      vertexShader: BEAD_VERT,
      fragmentShader: BEAD_FRAG,
      uniforms: { uOpacity: { value: 0 }, uPx: { value: 600 }, uSize: { value: 0.085 } },
    });
    this.pathMat = new THREE.ShaderMaterial({
      ...common,
      vertexShader: PATH_VERT,
      fragmentShader: PATH_FRAG,
      uniforms: { uOpacity: { value: 0 }, uTime: { value: 0 }, uLength: { value: 1 } },
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.threadMat = new THREE.ShaderMaterial({
      ...common,
      vertexShader: THREAD_VERT,
      fragmentShader: THREAD_FRAG,
      uniforms: { uOpacity: { value: 0 } },
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const threadGeo = new THREE.BufferGeometry();
    this.threadPos = new THREE.BufferAttribute(new Float32Array(THREAD_POINTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const across = new Float32Array(THREAD_POINTS * 2);
    const index = new Uint16Array((THREAD_POINTS - 1) * 6);
    for (let i = 0; i < THREAD_POINTS; i++) {
      across[i * 2] = -1;
      across[i * 2 + 1] = 1;
      if (i < THREAD_POINTS - 1) index.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6);
    }
    threadGeo.setAttribute("position", this.threadPos);
    threadGeo.setAttribute("aAcross", new THREE.BufferAttribute(across, 1));
    threadGeo.setIndex(new THREE.BufferAttribute(index, 1));
    threadGeo.setDrawRange(0, 0);
    this.threadMesh = new THREE.Mesh(threadGeo, this.threadMat);
    this.threadMesh.frustumCulled = false;
    this.threadMesh.renderOrder = 7;
    this.threadMesh.visible = false;
    this.threadMesh.name = "putt-thread";
    this.inner.add(this.threadMesh);
    this.inner.visible = false;
    const speck = new THREE.BufferGeometry();
    speck.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    for (const mat of [this.gridMat, this.pathMat, this.threadMat]) {
      const m = new THREE.Mesh(speck, mat);
      m.frustumCulled = false;
      this.warm.add(m);
    }
    const dot = new THREE.Points(speck, this.beadMat);
    dot.frustumCulled = false;
    this.warm.add(dot);
    this.warm.visible = false;
    this.group.add(this.inner, this.warm);
  }

  /** Build the shaders now (see `warm`). */
  prewarm(): void {
    this.warmFrames = 2;
    this.warm.visible = true;
  }

  /** Whether anything of the grid is being drawn (it fades for a moment after it is hidden). */
  get isDrawn(): boolean {
    return this.inner.visible;
  }

  /** A putt is struck from (x, z): its thread starts there. */
  threadStart(x: number, z: number): void {
    this.threadCount = 0;
    this.threadLeft = -1;
    this.threadMesh.visible = false;
    if (!this.survey) return;
    this.threadLast.set(x, z);
    this.threadPoint(0, x, z, 0, 0);
    this.threadPoint(1, x, z, 0, 0);
    this.threadCount = 2;
  }

  /** The rolling ball is at (x, z): the thread's head goes there, and a new point is laid down every few centimetres. */
  threadTo(x: number, z: number): void {
    const s = this.survey;
    if (!s || this.threadCount < 2 || this.threadLeft >= 0) return;
    // (beyond the surveyed green there is no ground to lay it on: the thread ends at the edge)
    const [u, v] = worldToSurvey(s, x, z);
    if (!surveyAt(s, u, v, this.at).inside) return;
    let dx = x - this.threadLast.x;
    let dz = z - this.threadLast.y;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return;
    dx /= d;
    dz /= d;
    const head = this.threadCount - 1;
    this.threadPoint(head, x, z, dx, dz);
    // (the first point takes the direction the ball left in)
    if (head === 1) this.threadPoint(0, this.threadLast.x, this.threadLast.y, dx, dz);
    if (d >= THREAD_STEP_M && this.threadCount < THREAD_POINTS) {
      this.threadLast.set(x, z);
      this.threadPoint(this.threadCount, x, z, dx, dz);
      this.threadCount++;
    }
    this.threadPos.needsUpdate = true;
    this.threadMesh.geometry.setDrawRange(0, (this.threadCount - 1) * 6);
    this.threadMesh.visible = true;
  }

  /** The putt has stopped: its thread stays a few seconds, then goes. */
  threadEnd(): void {
    if (this.threadLeft < 0) this.threadLeft = this.threadCount >= 2 && this.threadMesh.visible ? THREAD_STAYS_S + THREAD_GOES_S : 0;
  }

  private threadPoint(i: number, x: number, z: number, dx: number, dz: number): void {
    const s = this.survey;
    if (!s) return;
    const [u, v] = worldToSurvey(s, x, z);
    const y = this.laidAt(u, v) + LIFT_M + 0.014;
    this.threadPos.setXYZ(i * 2, x + dz * THREAD_HALF_M, y, z - dx * THREAD_HALF_M);
    this.threadPos.setXYZ(i * 2 + 1, x - dz * THREAD_HALF_M, y, z + dx * THREAD_HALF_M);
  }

  /** Where the ball is (world x/z): the grid and the beads keep clear of it. */
  setBall(x: number, z: number): void {
    (this.gridMat.uniforms.uBall.value as THREE.Vector2).set(x, z);
  }

  get isShown(): boolean {
    return this.wanted;
  }

  get hasGreen(): boolean {
    return this.survey !== null;
  }

  /**
   * Lay the grid on a surveyed green (null: no green, as between holes), over the ground as the
   * look on screen draws it. Nothing shows until `show(true)`.
   */
  setGreen(s: GreenSurvey | null, drawn: DrawnGround | null = null): void {
    this.dropGreen();
    this.survey = s;
    if (!s) return;
    this.laid = this.layOn(s, drawn);
    const laid = this.laid;

    // The mesh: every second node of the survey (half a metre), the grid lines drawn on it by the shader
    const stride = 2;
    const m = Math.floor((s.n - 1) / stride) + 1;
    const pos = new Float32Array(m * m * 3);
    const grid = new Float32Array(m * m * 2);
    const steep = new Float32Array(m * m);
    const edge = new Float32Array(m * m);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        const k = j * stride * s.n + i * stride;
        const u = s.u0 + i * stride * s.cell;
        const v = s.v0 + j * stride * s.cell;
        const [x, z] = surveyToWorld(s, u, v);
        const o = j * m + i;
        pos[o * 3] = x;
        pos[o * 3 + 1] = laid[k] + LIFT_M;
        pos[o * 3 + 2] = z;
        grid[o * 2] = u;
        grid[o * 2 + 1] = v;
        steep[o] = Math.hypot(s.gu[k], s.gv[k]);
        edge[o] = s.edge[k];
      }
    }
    // (only the cells that touch the putting surface)
    const index: number[] = [];
    for (let j = 0; j < m - 1; j++) {
      for (let i = 0; i < m - 1; i++) {
        const a = j * m + i;
        const b = a + 1;
        const c = a + m;
        const d = c + 1;
        if (Math.min(edge[a], edge[b], edge[c], edge[d]) > 0.6) continue;
        index.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aGrid", new THREE.BufferAttribute(grid, 2));
    geo.setAttribute("aSteep", new THREE.BufferAttribute(steep, 1));
    geo.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    this.gridMesh = new THREE.Mesh(geo, this.gridMat);
    this.gridMesh.name = "putt-grid";
    this.gridMesh.renderOrder = 4;
    this.inner.add(this.gridMesh);

    // The beads: one to every metre of every line, where the line is on the putting surface
    this.beads = [];
    const iMin = Math.ceil(s.u0);
    const iMax = Math.floor(s.u0 + (s.n - 1) * s.cell);
    const jMin = Math.ceil(s.v0);
    const jMax = Math.floor(s.v0 + (s.n - 1) * s.cell);
    let seed = 0;
    for (let j = jMin; j <= jMax; j++) {
      for (let i = iMin; i <= iMax; i++) {
        for (const axis of [0, 1] as const) {
          // (half a metre along its line from the crossing, so two beads do not start on one spot)
          const u = i + (axis === 0 ? 0.5 : 0);
          const v = j + (axis === 1 ? 0.5 : 0);
          if (surveyAt(s, u, v, this.at).edge > -0.15 || !this.at.inside) continue;
          // (spread over the common clock by a fixed sequence: the same green always looks the same)
          seed = (seed * 16807 + 12345) % 2147483647;
          const phase = (seed / 2147483647) * BEAD_LIFE_S;
          this.beads.push({ homeU: u, homeV: v, u, v, axis, phase, age: phase });
        }
      }
    }
    const count = this.beads.length;
    const beadGeo = new THREE.BufferGeometry();
    beadGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    beadGeo.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage));
    beadGeo.setAttribute("aSteep", new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage));
    beadGeo.boundingSphere = geo.boundingSphere?.clone() ?? null;
    this.beadPoints = new THREE.Points(beadGeo, this.beadMat);
    this.beadPoints.name = "putt-beads";
    this.beadPoints.renderOrder = 5;
    this.beadPoints.onBeforeRender = (renderer, _scene, camera) => {
      // a bead is a size on the ground, not on the screen: pixels per metre at one metre from the eye
      const target = renderer.getRenderTarget();
      const h = target ? target.height : renderer.getDrawingBufferSize(this.size).y;
      this.beadMat.uniforms.uPx.value = h * 0.5 * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5];
    };
    this.inner.add(this.beadPoints);
    this.stepBeads(0);
  }

  /** The height to lay the grid on at every node: never under the true ground (the ball lies on that), never under the drawn one. */
  private layOn(s: GreenSurvey, drawn: DrawnGround | null): Float32Array {
    const laid = new Float32Array(s.height);
    if (!drawn) return laid;
    for (let j = 0; j < s.n; j++) {
      for (let i = 0; i < s.n; i++) {
        const [x, z] = surveyToWorld(s, s.u0 + i * s.cell, s.v0 + j * s.cell);
        const k = j * s.n + i;
        laid[k] = Math.max(laid[k], drawn(x, z));
      }
    }
    return laid;
  }

  /** The look on screen has changed: lay the grid, as it is, on the ground the new look draws. */
  drape(drawn: DrawnGround | null): void {
    const s = this.survey;
    const mesh = this.gridMesh;
    if (!s || !mesh) return;
    const laid = this.layOn(s, drawn);
    this.laid = laid;
    const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const stride = 2;
    const m = Math.floor((s.n - 1) / stride) + 1;
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) pos.setY(j * m + i, laid[j * stride * s.n + i * stride] + LIFT_M);
    }
    pos.needsUpdate = true;
    this.setPath(this.path);
  }

  /** Height of the laid grid's ground at a point of the survey's frame. */
  private laidAt(u: number, v: number): number {
    const s = this.survey;
    const laid = this.laid;
    if (!s || !laid) return 0;
    const n = s.n;
    const fi = (u - s.u0) / s.cell;
    const fj = (v - s.v0) / s.cell;
    const i = Math.max(0, Math.min(n - 2, Math.floor(fi)));
    const j = Math.max(0, Math.min(n - 2, Math.floor(fj)));
    const a = Math.max(0, Math.min(1, fi - i));
    const b = Math.max(0, Math.min(1, fj - j));
    const k = j * n + i;
    return laid[k] * (1 - a) * (1 - b) + laid[k + 1] * a * (1 - b) + laid[k + n] * (1 - a) * b + laid[k + n + 1] * a * b;
  }

  /** Show or hide the grid; it comes and goes over a third of a second. */
  show(on: boolean): void {
    this.wanted = on && this.survey !== null;
    if (this.wanted) this.inner.visible = true;
  }

  /**
   * The line of a read putt, world x/z pairs from the ball to the cup (null: none). Drawn as a
   * ribbon on the green; it shows and hides with the grid.
   */
  setPath(path: number[] | null): void {
    this.path = path;
    if (this.pathMesh) {
      this.inner.remove(this.pathMesh);
      this.pathMesh.geometry.dispose();
      this.pathMesh = null;
    }
    const s = this.survey;
    if (!s || !path || path.length < 4) return;
    const count = path.length / 2;
    const pos = new Float32Array(count * 2 * 3);
    const along = new Float32Array(count * 2);
    const across = new Float32Array(count * 2);
    const half = 0.045;
    let length = 0;
    for (let i = 0; i < count; i++) {
      const x = path[i * 2];
      const z = path[i * 2 + 1];
      const a = Math.max(0, i - 1);
      const b = Math.min(count - 1, i + 1);
      let tx = path[b * 2] - path[a * 2];
      let tz = path[b * 2 + 1] - path[a * 2 + 1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      if (i > 0) length += Math.hypot(x - path[i * 2 - 2], z - path[i * 2 - 1]);
      const [u, v] = worldToSurvey(s, x, z);
      const y = this.laidAt(u, v) + LIFT_M + 0.012;
      for (const side of [0, 1]) {
        const o = i * 2 + side;
        const w = side === 0 ? -half : half;
        pos[o * 3] = x - tz * w;
        pos[o * 3 + 1] = y;
        pos[o * 3 + 2] = z + tx * w;
        along[o] = length;
        across[o] = side === 0 ? -1 : 1;
      }
    }
    const index: number[] = [];
    for (let i = 0; i < count - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aAlong", new THREE.BufferAttribute(along, 1));
    geo.setAttribute("aAcross", new THREE.BufferAttribute(across, 1));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    this.pathMat.uniforms.uLength.value = length;
    this.pathMesh = new THREE.Mesh(geo, this.pathMat);
    this.pathMesh.name = "putt-line";
    this.pathMesh.renderOrder = 6;
    this.inner.add(this.pathMesh);
  }

  update(dt: number): void {
    if (this.warmFrames > 0 && --this.warmFrames === 0) this.warm.visible = false;
    if (!this.survey) return;
    const to = this.wanted ? 1 : 0;
    if (this.shown !== to) {
      const step = dt / 0.35;
      this.shown = to > this.shown ? Math.min(1, this.shown + step) : Math.max(0, this.shown - step);
    }
    if (this.shown <= 0 && !this.wanted) {
      this.inner.visible = false;
      return;
    }
    this.clock += dt;
    this.gridMat.uniforms.uOpacity.value = this.shown * 0.82;
    this.beadMat.uniforms.uOpacity.value = this.shown;
    this.pathMat.uniforms.uOpacity.value = this.shown * 0.95;
    this.pathMat.uniforms.uTime.value = this.clock;
    if (this.threadLeft > 0) {
      this.threadLeft = Math.max(0, this.threadLeft - dt);
      if (this.threadLeft === 0) this.threadMesh.visible = false;
    }
    this.threadMat.uniforms.uOpacity.value = this.shown * THREAD_OPACITY * (this.threadLeft < 0 ? 1 : Math.min(1, this.threadLeft / THREAD_GOES_S));
    this.stepBeads(dt);
  }

  /** Move every bead down its line by the slope under it, and start those again whose life is over. */
  private stepBeads(dt: number): void {
    const s = this.survey;
    const points = this.beadPoints;
    if (!s || !points) return;
    const pos = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const alpha = points.geometry.getAttribute("aAlpha") as THREE.BufferAttribute;
    const steep = points.geometry.getAttribute("aSteep") as THREE.BufferAttribute;
    const p = this.at;
    const ball = this.gridMat.uniforms.uBall.value as THREE.Vector2;
    for (let i = 0; i < this.beads.length; i++) {
      const b = this.beads[i];
      b.age += dt;
      if (b.age >= BEAD_LIFE_S) {
        b.age -= BEAD_LIFE_S;
        b.u = b.homeU;
        b.v = b.homeV;
      }
      surveyAt(s, b.u, b.v, p);
      const fall = b.axis === 0 ? -p.gu : -p.gv;
      const speed = Math.max(-BEAD_MAX_MS, Math.min(BEAD_MAX_MS, fall * BEAD_SPEED));
      if (b.axis === 0) b.u += speed * dt;
      else b.v += speed * dt;
      const [x, z] = surveyToWorld(s, b.u, b.v);
      pos.setXYZ(i, x, this.laidAt(b.u, b.v) + LIFT_M + 0.006, z);
      // in over the first moments of its life, out over the last; a bead on level ground is faint
      // and still, one on a slope bright and quick; none beyond the putting surface
      const life = Math.min(1, b.age / 0.35) * Math.min(1, (BEAD_LIFE_S - b.age) / 0.6);
      const moving = Math.min(1, Math.abs(fall) / 0.012);
      const onGreen = p.edge < 0 ? 1 : Math.max(0, 1 - p.edge / 0.3);
      const clear = Math.max(0, Math.min(1, (Math.hypot(x - ball.x, z - ball.y) - BALL_CLEAR_M[0]) / (BALL_CLEAR_M[1] - BALL_CLEAR_M[0])));
      alpha.setX(i, life * (0.3 + 0.7 * moving) * onGreen * clear);
      steep.setX(i, Math.hypot(p.gu, p.gv));
    }
    pos.needsUpdate = true;
    alpha.needsUpdate = true;
    steep.needsUpdate = true;
  }

  /** Beads on the green now (for tests and the frame-time check). */
  get beadCount(): number {
    return this.beads.length;
  }

  private dropGreen(): void {
    this.setPath(null);
    if (this.gridMesh) {
      this.inner.remove(this.gridMesh);
      this.gridMesh.geometry.dispose();
      this.gridMesh = null;
    }
    if (this.beadPoints) {
      this.inner.remove(this.beadPoints);
      this.beadPoints.geometry.dispose();
      this.beadPoints = null;
    }
    this.beads = [];
    this.threadCount = 0;
    this.threadLeft = 0;
    this.threadMesh.visible = false;
    this.survey = null;
    this.laid = null;
    this.wanted = false;
    this.shown = 0;
    this.inner.visible = false;
  }

  dispose(): void {
    this.dropGreen();
    this.gridMat.dispose();
    this.beadMat.dispose();
    this.pathMat.dispose();
    this.threadMesh.geometry.dispose();
    this.threadMat.dispose();
    (this.warm.children[0] as THREE.Mesh).geometry.dispose();
  }
}
