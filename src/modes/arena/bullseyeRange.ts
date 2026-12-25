// ============================================================================
// The range Bullseye is played on, built as the golf courses' Realistic look
// is: scanned turf mown in stripes, first cut, rough with standing grass and
// flowers, bunkers with sod lips, a pond that mirrors the sky, scanned trees,
// and wooded hills out to the horizon (../fantasy/course/realistic).
//
// The land: a mown tee on the brow of a hill, a grass bank in front of it, and
// a valley that opens out from there. The target is painted on the turf itself,
// in the ground's own shader, as a sponsor's mark is on a playing field: the
// blades, the mowing stripes and the shadows show through it.
// ============================================================================
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildRealisticBunkerLips } from "../fantasy/course/realistic/bunkerLips";
import { getRealisticBiomeProfile, type RealisticBiomeProfile } from "../fantasy/course/realistic/biomeProfiles";
import { populateRealisticForest, type TreePlacementLike } from "../fantasy/course/realistic/courseForest";
import { buildGroundData, type GroundMetrics } from "../fantasy/course/realistic/groundData";
import { buildRealisticTerrainApron } from "../fantasy/course/realistic/terrainApron";
import { createRealisticTerrainMaterial } from "../fantasy/course/realistic/terrainMaterial";
import { realisticPrePasses } from "../fantasy/course/realistic/renderPipeline";
import { buildRealisticWater, REALISTIC_NO_REFLECT_LAYER } from "../fantasy/course/realistic/water";
import type { CourseThemeId } from "../fantasy/course/courseTypes";
import { BULLSEYE_POINTS, BULLSEYE_RINGS, bullseyeDrop, bullseyeScale } from "./targetGames";

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** The course whose summer light and turf the range has. */
export const BULLSEYE_THEME: CourseThemeId = "magic-golf";

const RECT = { minX: -170, maxX: 170, minZ: -392, maxZ: 52 };
const SEED = 4177;

type Oval = { x: number; z: number; rx: number; rz: number; rot: number; phase: number };

/** The pond down in the valley, on the left, clear of every target's rings. */
const POND: Oval = { x: -101, z: -186, rx: 35, rz: 56, rot: 0.22, phase: 0.6 };
/** Sand along the edges of the mown range. */
const BUNKERS: readonly Oval[] = [
  { x: 39, z: -62, rx: 6.5, rz: 4.6, rot: 0.5, phase: 1.1 },
  { x: -47, z: -88, rx: 7.5, rz: 5, rot: -0.4, phase: 2.3 },
  { x: 58, z: -128, rx: 7, rz: 10, rot: 0.2, phase: 0.2 },
  { x: 66, z: -148, rx: 5.2, rz: 6.4, rot: -0.3, phase: 3.4 },
  { x: 60, z: -222, rx: 8.5, rz: 6.5, rot: 0.7, phase: 4.2 },
  { x: -57, z: -262, rx: 9, rz: 6.5, rot: -0.5, phase: 5.1 },
  { x: 24, z: -318, rx: 10, rz: 5.5, rot: 0.15, phase: 2.9 },
  { x: -22, z: -324, rx: 8, rz: 5, rot: -0.2, phase: 0.9 },
];

/** How far out from an oval's middle a point is: 1 at its edge, which wanders a little. */
function ovalNorm(o: Oval, x: number, z: number): number {
  const dx = x - o.x;
  const dz = z - o.z;
  if (Math.max(Math.abs(dx), Math.abs(dz)) > 9 * Math.max(o.rx, o.rz)) return 9;
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const u = (dx * c + dz * s) / o.rx;
  const v = (-dx * s + dz * c) / o.rz;
  const a = Math.atan2(v, u);
  return Math.hypot(u, v) / (1 + 0.13 * Math.sin(a * 2 + o.phase) + 0.08 * Math.sin(a * 3 - o.phase * 1.7));
}

/** Smooth swells, -1..1. */
function swell(x: number, z: number, seed: number): number {
  return (
    (Math.sin(x * 0.037 + seed * 1.7) * Math.cos(z * 0.033 - seed * 0.9) + Math.sin(x * 0.071 - z * 0.059 + seed * 2.3) * 0.5 + Math.cos(x * 0.131 + z * 0.117 - seed * 3.1) * 0.25) /
    1.75
  );
}

/** Half the width of the mown range `out` metres from the tee: it opens like a fan and closes round the far end. */
function mownHalf(x: number, out: number): number {
  const side = x < 0 ? 0 : 2.1;
  const wander = Math.sin(out * 0.034 + side) * 3.4 + Math.sin(out * 0.083 + side * 2.3) * 1.5;
  return lerp(17, 52, smooth(0, 150, out)) + wander * smooth(20, 70, out) - 20 * smooth(255, 330, out);
}

/** How far outside the mown range a point is (m; negative on it). */
function mownSd(x: number, z: number): number {
  return Math.max(Math.abs(x) - mownHalf(x, -z), -z - 334 + (x * x) / 160, z + 4);
}

const POND_LEVEL = -bullseyeDrop(-POND.z) - 0.4;

/** How high the ground lies (m); the tee is at 0. The same for the picture and for the ball. */
export function bullseyeGround(x: number, z: number): number {
  const out = -z;
  // the brow of the hill is not ruled straight across: beside the tee it bends back and forth
  const beside = smooth(7, 26, Math.abs(x));
  const brow = beside * (3.5 * Math.sin(x * 0.11 + 0.8) + 2 * Math.sin(x * 0.047 + 2));
  let h = -bullseyeDrop(out - brow);
  // the mown range has the slow roll of a fairway; beyond it the land is wilder and climbs to wooded hills
  const past = Math.max(0, Math.abs(x) - mownHalf(x, out));
  const offTee = smooth(12, 60, Math.hypot(x, z));
  h += swell(x * 1.1, z * 1.1, 7.7) * 0.42 * offTee;
  h += swell(x * 1.9, z * 1.9, 3.1) * 1.5 * smooth(6, 34, past);
  h += smooth(10, 105, past) * (15 + 6 * swell(x * 0.55, z * 0.55, 1.9)) * smooth(-30, 70, out);
  h += smooth(318, 392, out) * (9 + 3 * swell(x * 0.8, z * 0.4, 5.2));
  // behind the tee the hill goes on up, gently
  h += smooth(12, 52, z) * 3.2;

  const pond = ovalNorm(POND, x, z);
  if (pond < 2.6) {
    // the land comes down to the water, and under it
    h = lerp(h, Math.min(h, POND_LEVEL + 0.9 + Math.max(0, pond - 1.1) * 9), 1 - smooth(1.7, 2.6, pond));
    h = lerp(h, POND_LEVEL - 1.9, 1 - smooth(0.72, 1.16, pond));
  }
  for (const b of BUNKERS) {
    const n = ovalNorm(b, x, z);
    if (n >= 1.45) continue;
    h += n < 1 ? -1.05 * Math.cos(n * Math.PI * 0.5) : 0.3 * Math.sin(((n - 1) / 0.45) * Math.PI);
  }
  return h;
}

/** Where the pond lies its surface (m), elsewhere null. */
export function bullseyeWater(x: number, z: number): number | null {
  return ovalNorm(POND, x, z) < 1.2 && bullseyeGround(x, z) < POND_LEVEL ? POND_LEVEL : null;
}

function metrics(x: number, z: number, out: GroundMetrics): GroundMetrics {
  out.fairwaySd = mownSd(x, z);
  out.greenNorm = 9;
  let b = 9;
  for (const o of BUNKERS) b = Math.min(b, ovalNorm(o, x, z));
  out.bunkerNorm = b;
  out.waterNorm = ovalNorm(POND, x, z);
  // collars of longer grass round the sand and the water
  if (b < 1.5) out.fairwaySd = Math.max(out.fairwaySd, 1 + (1.5 - b) * 6);
  if (out.waterNorm < 1.25) out.fairwaySd = Math.max(out.fairwaySd, 9);
  // the tee: a rectangle mown shorter, with rounded corners
  const tx = Math.max(0, Math.abs(x) - 3.6);
  const tz = Math.max(0, Math.abs(z - 2.6) - 2.9);
  out.teeSd = Math.max(Math.abs(x) - 4.6, Math.abs(z - 2.6) - 3.9, Math.hypot(tx, tz) - 1);
  return out;
}

// ---------------------------------------------------------------------------
// The target, painted on the turf
// ---------------------------------------------------------------------------

/** The rings' paint, the bullseye first: an archery target's colours as line-marking paint has them. */
const PAINT = ["#f6c50e", "#cf2321", "#1c66bd", "#17181c", "#f3f1e8"];

/** Rings, the lines between them and what each is worth; alpha is where there is paint. */
function drawTarget(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const S = 2048;
  const canvas = document.createElement("canvas");
  canvas.width = S;
  canvas.height = S;
  const c = canvas.getContext("2d");
  if (!c) return null;
  const mid = S / 2;
  const outer = BULLSEYE_RINGS[BULLSEYE_RINGS.length - 1];
  const px = (m: number): number => (m / outer) * (mid - 12);
  const disc = (m: number, colour: string): void => {
    c.fillStyle = colour;
    c.beginPath();
    c.arc(mid, mid, px(m), 0, Math.PI * 2);
    c.fill();
  };
  for (let i = BULLSEYE_RINGS.length - 1; i >= 0; i--) {
    if (i < BULLSEYE_RINGS.length - 1) disc(BULLSEYE_RINGS[i] + 0.09, "#f3f1e8");
    disc(BULLSEYE_RINGS[i] - (i < BULLSEYE_RINGS.length - 1 ? 0.09 : 0), PAINT[i]);
  }
  // What a ring is worth stands on the near side of it. Seen from the tee the ground is
  // foreshortened, so the figures are drawn tall, as words on a road are.
  c.textAlign = "center";
  c.textBaseline = "middle";
  const figure = (text: string, atM: number, tallM: number, colour: string): void => {
    c.save();
    c.translate(mid, mid + px(atM));
    c.scale(0.86, 1.32);
    c.fillStyle = colour;
    c.font = `900 ${Math.round(px(tallM) * 1.02)}px 'Avenir Next', 'Helvetica Neue', Arial, sans-serif`;
    c.fillText(text, 0, 0);
    c.restore();
  };
  figure(String(BULLSEYE_POINTS[0]), 0.1, 3, "#17181c");
  figure(String(BULLSEYE_POINTS[1]), 5.1, 2.1, "#f3f1e8");
  figure(String(BULLSEYE_POINTS[2]), 9.1, 2.1, "#f3f1e8");
  figure(String(BULLSEYE_POINTS[3]), 13.1, 2.1, "#f3f1e8");
  figure(String(BULLSEYE_POINTS[4]), 17.1, 2.1, "#17181c");
  return canvas;
}

type PaintUniforms = { tPaint: { value: THREE.Texture | null }; uPaint: { value: THREE.Vector3 } };

/** Lays the target's paint over the turf in the ground's own shader. `uPaint`: middle z, radius, how much of it is there. */
function paintable(material: THREE.MeshStandardMaterial, uniforms: PaintUniforms): void {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const anchor = "float terrNormalFade";
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D tPaint;\nuniform vec3 uPaint;").replace(
      anchor,
      /* glsl */ `/*turf*/
      {
        vec2 pq = vec2(wxz.x, wxz.y - uPaint.x) / max(uPaint.y, 0.01);
        float pr = length(pq);
        if (uPaint.z > 0.0 && pr < 1.02) {
          vec4 pt = texture2D(tPaint, vec2(0.5 + pq.x * 0.4941, 0.5 - pq.y * 0.4941));
          float edge = max(fwidth(pr), 0.0015);
          float cover = (1.0 - smoothstep(1.0 - edge, 1.0 + edge, pr)) * uPaint.z;
          // the paint sits on the blades: thinner where the sward is open, and the turf's own light
          // and dark (blades, tussocks, the mower's stripes) goes on through it
          float sward = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) / max(dot(uFairwayColor, vec3(0.3, 0.59, 0.11)), 0.01);
          cover *= 0.93 - 0.1 * smoothstep(0.5, 0.78, nMid) * (0.35 + 0.65 * nHi) - 0.04 * smoothstep(0.5, 0.72, nLow);
          vec3 paint = pt.rgb * clamp(0.3 + 0.62 * sward, 0.4, 1.2) * 0.72;
          diffuseColor.rgb = mix(diffuseColor.rgb, paint, cover);
          terrTurf *= 1.0 - 0.8 * cover;
        }
      }
      ` + anchor,
    );
    // (how much of a pixel is living turf is worked out after this in the ground's shader: here it is needed before)
    const turf = "float terrTurf = (lw[0] + lw[1] + lw[2]) / wSum;";
    // (a tee as it is in the morning: the courses' has old divots filled with sand, and one lay by the ball like a second ball)
    shader.fragmentShader = shader.fragmentShader.replace("if (wTee > 0.5 && camDist < 60.0)", "if (false)");
    shader.fragmentShader = shader.fragmentShader.replace(turf, "").replace("/*turf*/", turf);
  };
  material.customProgramCacheKey = () => key + "-bullseye";
}

// ---------------------------------------------------------------------------
// Things standing on the range
// ---------------------------------------------------------------------------

const BOARDS = [50, 100, 150, 200, 250] as const;

/** The faces of all the distance boards under one another in one picture: cream figures on green enamel. */
function boardFaces(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 288 * BOARDS.length;
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.fillStyle = "#17402b";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.textAlign = "center";
  c.textBaseline = "middle";
  BOARDS.forEach((dist, i) => {
    const top = i * 288;
    c.strokeStyle = "#e9e2cc";
    c.lineWidth = 9;
    c.beginPath();
    c.roundRect(20, top + 20, 472, 248, 22);
    c.stroke();
    c.fillStyle = "#f4efdf";
    c.font = "800 190px 'Avenir Next', 'Helvetica Neue', Arial, sans-serif";
    c.fillText(String(dist), 256, top + 154);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** The flag's cloth: warm white with the target on it. */
function flagFace(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 256;
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.fillStyle = "#cf2321";
  c.fillRect(0, 0, 384, 256);
  for (const [r, colour] of [[88, "#f3f1e8"], [60, "#cf2321"], [32, "#f6c50e"]] as const) {
    c.fillStyle = colour;
    c.beginPath();
    c.arc(192, 128, r, 0, Math.PI * 2);
    c.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export type BullseyeRange = {
  readonly group: THREE.Group;
  /** Puts the target `targetM` out and the flag in the middle of it; null puts it away. */
  setTarget(targetM: number | null): void;
  /** The woods are not all in yet (their models are loaded, and the far trees' pictures made, after the start). */
  growing(): boolean;
  /** The top of the flagstick (m over the tee's level). */
  readonly flagTop: THREE.Vector3;
  update(t: number): void;
  dispose(): void;
};

/** How tall the flagstick is at 60 m (m); it grows a little with the distance, as the rings do. */
const STICK_M = 6.2;

/** The range without its pictures: where there is no browser to load them (the tests) the game is played on the bare land. */
function bareRange(): BullseyeRange {
  const flagTop = new THREE.Vector3();
  return {
    group: new THREE.Group(),
    flagTop,
    setTarget: (targetM) => void (targetM !== null && flagTop.set(0, bullseyeGround(0, -targetM) + STICK_M, -targetM)),
    growing: () => false,
    update: () => undefined,
    dispose: () => undefined,
  };
}

export function buildBullseyeRange(): BullseyeRange {
  if (typeof Image === "undefined") return bareRange();
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const updaters: ((t: number) => void)[] = [];
  // (the course's own, with a fresher green in the rough and lower hills far off: the tee is high, and sees sky over them)
  const base = getRealisticBiomeProfile(BULLSEYE_THEME);
  const biome: RealisticBiomeProfile = {
    ...base,
    terrain: { ...base.terrain, fairway: [0.064, 0.138, 0.028], green: [0.074, 0.158, 0.036], rough: [0.05, 0.105, 0.03], fescueTint: [0.42, 0.56, 0.24], fescueBoost: 0 },
    horizon: { ...base.horizon, heightScale: 0.42 },
  };

  // ---- the ground ----
  const width = RECT.maxX - RECT.minX;
  const depth = RECT.maxZ - RECT.minZ;
  const segX = 300;
  const segZ = 444;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate((RECT.minX + RECT.maxX) / 2, 0, (RECT.minZ + RECT.maxZ) / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const heights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    heights[i] = bullseyeGround(pos.getX(i), pos.getZ(i));
    pos.setY(i, heights[i]);
  }
  geo.computeVertexNormals();
  const ground = buildGroundData({
    ...RECT,
    heights,
    gridW: segX + 1,
    gridH: segZ + 1,
    metrics,
    smallestHazard: 4.6,
    waterLevel: POND_LEVEL,
    hasWater: true,
    fringeNorm: 0.2,
    stripeHeading: 0,
    heightBase: -20,
    autumn: false,
  });
  const terrain = createRealisticTerrainMaterial(ground, biome, { sculptedLips: true });
  const paint: PaintUniforms = { tPaint: { value: null }, uPaint: { value: new THREE.Vector3(0, 1, 0) } };
  const painted = drawTarget();
  if (painted) {
    const map = new THREE.CanvasTexture(painted);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 16;
    paint.tPaint.value = map;
    disposables.push(map);
    paintable(terrain.material, paint);
  }
  const land = new THREE.Mesh(geo, terrain.material);
  land.receiveShadow = true;
  group.add(land);
  disposables.push(geo, terrain, ground);

  const apron = buildRealisticTerrainApron({ ...RECT, heightAt: ground.heightAt, waterLevel: POND_LEVEL, hasWater: false }, terrain.material);
  group.add(apron.mesh);
  disposables.push(apron);
  ground.outerLand = (n, rnd) => apron.scatter(n, rnd);

  const lipMaterial = createRealisticTerrainMaterial(ground, biome, { sculptedLips: true, lip: true });
  const lips = buildRealisticBunkerLips(BUNKERS, ground, lipMaterial.material);
  group.add(lips.mesh);
  disposables.push(lipMaterial, lips);

  const passesBefore = new Set(realisticPrePasses);
  const water = buildRealisticWater(ground, POND.rx * 3, POND.rz * 3, POND.x, POND.z, [0.018, 0.07, 0.085], 0.06);
  group.add(water.mesh);
  disposables.push(water);
  updaters.push((t) => water.update(t));
  // The mirror image costs a third of a frame: the whole valley drawn once more. It is made only when
  // the pond is in the picture, and while the camera stands still (all the time one spends on the tee)
  // only every now and then, for the wind in the trees.
  const mirror = [...realisticPrePasses].find((pass) => !passesBefore.has(pass));
  if (mirror) {
    const eye = new THREE.Matrix4();
    const seen = new THREE.Matrix4();
    const view = new THREE.Frustum();
    const pondBall = new THREE.Sphere(new THREE.Vector3(POND.x, POND_LEVEL, POND.z), Math.max(POND.rx, POND.rz) * 1.25);
    let still = 0;
    let away = true;
    const sparing: typeof mirror = (renderer, scene, camera) => {
      eye.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (!view.setFromProjectionMatrix(eye).intersectsSphere(pondBall)) {
        away = true;
        return;
      }
      let moved = 0;
      for (let i = 0; i < 16; i++) moved = Math.max(moved, Math.abs(eye.elements[i] - seen.elements[i]));
      seen.copy(eye);
      still = moved > 2e-3 ? 0 : still + 1;
      if (still < 8 || still % 5 === 0) mirror(renderer, scene, camera);
      // (it draws every second time it is asked: a pond that has just come into view is not shown with an old picture)
      if (away) mirror(renderer, scene, camera);
      away = false;
    };
    realisticPrePasses.delete(mirror);
    realisticPrePasses.add(sparing);
    disposables.push({ dispose: () => realisticPrePasses.delete(sparing) });
  }

  // ---- the woods: up both sides of the valley and round its far end, in stands with clearings between ----
  let s = SEED;
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const trees: TreePlacementLike[] = [];
  for (let i = 0; i < 4200 && trees.length < 760; i++) {
    const x = RECT.minX + 4 + rnd() * (width - 8);
    const z = RECT.minZ + 4 + rnd() * (depth - 8);
    const past = mownSd(x, z);
    if (past < 15 || ovalNorm(POND, x, z) < 1.35) continue;
    // (the tee looks out free: nothing close in front of it, and nothing behind it to stand under)
    if (Math.hypot(x, z) < 26 || (z < 0 && Math.abs(x) < 15 + -z * 0.5)) continue;
    const stand = 0.5 + 0.5 * swell(x * 1.5, z * 1.5, 12.4);
    if (stand < 0.36 - 0.2 * smooth(20, 80, past)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5.2)) continue;
    trees.push({ x, y: bullseyeGround(x, z), z, scale: 0.9 + rnd() * 0.95, rotY: rnd() * Math.PI * 2, lean: (rnd() - 0.5) * 0.08, tint: rnd() });
  }
  populateRealisticForest(group, trees, ground, { autumn: false, seed: SEED, teePos: [0, 0], biome }, disposables, updaters);

  // ---- distance boards down both sides: posts, boards and faces are one mesh each (they were eight draws a board, in every shadow map too) ----
  const oak = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.2, 0.125, 0.07), roughness: 0.84 });
  const enamel = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.012, 0.05, 0.026), roughness: 0.45 });
  const figures = boardFaces();
  const face = new THREE.MeshStandardMaterial({ color: figures ? 0xffffff : 0x17402b, map: figures, roughness: 0.42 });
  disposables.push(oak, enamel, face);
  if (figures) disposables.push(figures);
  const parts: { posts: THREE.BufferGeometry[]; boards: THREE.BufferGeometry[]; faces: THREE.BufferGeometry[] } = { posts: [], boards: [], faces: [] };
  const spot = new THREE.Matrix4();
  BOARDS.forEach((dist, i) => {
    const k = 1 + dist / 170;
    // (clear of the rings of a target set at that distance; on the left the trophy board stands at 50 m)
    const side = BULLSEYE_RINGS[BULLSEYE_RINGS.length - 1] * bullseyeScale(dist) + 6;
    for (const sx of dist === 50 ? [1] : [-1, 1]) {
      const x = sx * side;
      spot.makeRotationY(Math.atan2(-x, dist) * 0.8).setPosition(x, bullseyeGround(x, -dist), -dist);
      parts.boards.push(new THREE.BoxGeometry(2.5 * k, 1.4 * k, 0.1).translate(0, 1.75 * k, 0.08 * k).applyMatrix4(spot));
      const front = new THREE.PlaneGeometry(2.5 * k, 1.4 * k).translate(0, 1.75 * k, 0.08 * k + 0.056);
      const uv = front.attributes.uv as THREE.BufferAttribute;
      for (let n = 0; n < uv.count; n++) uv.setY(n, (BOARDS.length - 1 - i + uv.getY(n)) / BOARDS.length);
      parts.faces.push(front.applyMatrix4(spot));
      for (const px of [-0.85, 0.85]) parts.posts.push(new THREE.BoxGeometry(0.13 * k, 2.5 * k, 0.13 * k).translate(px * k, 1.1 * k, -0.03 * k).applyMatrix4(spot));
    }
  });
  for (const [pieces, material, casts] of [[parts.posts, oak, true], [parts.boards, enamel, true], [parts.faces, face, false]] as const) {
    const whole = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    const mesh = new THREE.Mesh(whole, material);
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    mesh.layers.set(REALISTIC_NO_REFLECT_LAYER);
    group.add(mesh);
    disposables.push(whole);
  }

  // ---- the tee's markers: turned oak balls, painted white ----
  const markerGeo = new THREE.SphereGeometry(0.085, 28, 18);
  const markerMat = new THREE.MeshPhysicalMaterial({ color: 0xf1efe8, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  disposables.push(markerGeo, markerMat);
  for (const sx of [-1, 1]) {
    const marker = new THREE.Mesh(markerGeo, markerMat);
    marker.position.set(sx * 1.9, 0.08, -0.35);
    marker.castShadow = true;
    group.add(marker);
  }

  // ---- the flag in the bullseye ----
  const flag = new THREE.Group();
  const stickGeo = new THREE.CylinderGeometry(0.045, 0.06, STICK_M, 14);
  const stickMat = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.35 });
  const stick = new THREE.Mesh(stickGeo, stickMat);
  stick.position.y = STICK_M / 2;
  stick.castShadow = true;
  const knobGeo = new THREE.SphereGeometry(0.11, 16, 12);
  const knobMat = new THREE.MeshStandardMaterial({ color: 0xd9a928, roughness: 0.28, metalness: 0.85 });
  const knob = new THREE.Mesh(knobGeo, knobMat);
  knob.position.y = STICK_M + 0.07;
  const CLOTH_W = 2.5;
  const clothGeo = new THREE.PlaneGeometry(CLOTH_W, 1.65, 26, 8);
  clothGeo.translate(CLOTH_W / 2 + 0.05, STICK_M - 0.95, 0);
  const clothMap = flagFace();
  const clothMat = new THREE.MeshStandardMaterial({ color: clothMap ? 0xffffff : 0xcf2321, map: clothMap, roughness: 0.75, side: THREE.DoubleSide });
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.castShadow = true;
  cloth.frustumCulled = false;
  flag.add(stick, knob, cloth);
  flag.visible = false;
  group.add(flag);
  disposables.push(stickGeo, stickMat, knobGeo, knobMat, clothGeo, clothMat);
  if (clothMap) disposables.push(clothMap);
  const rest = (clothGeo.attributes.position as THREE.BufferAttribute).array.slice();

  // The far trees are pictures on cards, made once the first frame is about to be drawn. This range is
  // seen from high up with the sun behind the player, and there the cards' gloss turned whole woods silver: matt here.
  const FAR_TREE_KINDS = 5; // oak, maple, birch and two spruces
  const woods = group.getObjectByName("realistic-forest") ?? group;
  const matted = new Set<THREE.Material>();
  const mattFarTrees = (): void => {
    woods.children.forEach((o) => {
      if (!(o instanceof THREE.Mesh) || !o.name.endsWith("_impostor")) return;
      const material = o.material as THREE.MeshStandardMaterial;
      if (matted.has(material)) return;
      matted.add(material);
      const before = material.onBeforeCompile;
      const key = material.customProgramCacheKey();
      material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <aomap_fragment>",
          "#include <aomap_fragment>\nreflectedLight.directSpecular *= 0.1;\nreflectedLight.indirectSpecular *= 0.35;\nreflectedLight.directDiffuse *= vec3(0.74, 0.8, 0.62);",
        );
      };
      material.customProgramCacheKey = () => key + "-matt";
      material.needsUpdate = true;
    });
  };

  const flagTop = new THREE.Vector3();
  return {
    group,
    flagTop,
    growing: () => matted.size < FAR_TREE_KINDS,
    setTarget(targetM) {
      flag.visible = targetM !== null;
      if (targetM === null) {
        paint.uPaint.value.z = 0;
        return;
      }
      const k = bullseyeScale(targetM);
      const up = 0.8 + 0.6 * k;
      paint.uPaint.value.set(-targetM, BULLSEYE_RINGS[BULLSEYE_RINGS.length - 1] * k, 1);
      flag.position.set(0, bullseyeGround(0, -targetM) - 0.05, -targetM);
      flag.scale.setScalar(up);
      flagTop.set(0, flag.position.y + (STICK_M + 0.35) * up, -targetM);
    },
    update(t) {
      for (const u of updaters) u(t);
      // (before each is first drawn: its shader is then made once)
      if (matted.size < FAR_TREE_KINDS) mattFarTrees();
      if (!flag.visible) return;
      const p = clothGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const along = clamp01((rest[i * 3] - 0.05) / CLOTH_W);
        const y = rest[i * 3 + 1];
        p.setY(i, y - along * along * 0.22 + Math.sin(along * 5 - t * 4.1) * 0.03 * along);
        p.setZ(i, (Math.sin(along * 6.4 - t * 5.2 + y * 0.5) * 0.2 + Math.sin(along * 11 - t * 7.7 - y) * 0.05) * along);
      }
      p.needsUpdate = true;
      clothGeo.computeVertexNormals();
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
