import { buildSkyCliffs } from "./skyCliffs";
import { skyHeight, alternateFairway } from "./skyIslands";
import { ridgeSandDistance, ridgeTraps, sculptRidge } from "./ridgeStudio";
import { buildCourseBridge, courseBridgeSpan } from "./courseBridge";
import { type FairwayShape, SEMI_WIDTH, widenHole } from "./courseFairway";
import { bunkerReach, greenReach, waterReach } from "./courseGreen";
import { BANK_SLOPE, designLandform, type Landform } from "./courseLandform";
import { enhanceRealisticTerrainMaterial } from "./realisticPipeline";
import { buildGroundData, type GroundMetrics, type RealisticGroundData } from "./realistic/groundData";
import { getRealisticBiomeProfile } from "./realistic/biomeProfiles";
import { createRealisticTerrainMaterial } from "./realistic/terrainMaterial";
import { buildRealisticBunkerLips } from "./realistic/bunkerLips";
import { buildRealisticTerrainApron } from "./realistic/terrainApron";
import { buildRealisticTeeDetails } from "./realistic/teeDetails";
import { buildRealisticCourseFurniture } from "./realistic/courseFurniture";
import { buildRealisticFallingLeaves } from "./realistic/fallingLeaves";
import { buildRealisticReeds } from "./realistic/reeds";
import { buildRealisticWater, type RealisticWaterHandle } from "./realistic/water";
import { REALISTIC_OVERLAY_LAYER, realisticOverlays } from "./realistic/renderPipeline";
import { L } from "../../../i18n/index";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import {
  drawPinBeaconCanvas,
  getPhotorealGrassAlbedoTexture,
  getPhotorealGrassBumpTexture,
  getPhotorealGrassNormalTexture,
  getRailroadTieTimberTexture,
  getWaterRippleBumpTexture,
} from "./photorealTextures";
import {
  getEffectivePalette,
  resolveCourseLayout,
  type CourseLayoutProfile,
  type CoursePalette,
  type CourseSurface,
  type CourseThemeId,
  type GolfHoleSpec,
} from "./courseTypes";
import type { VisualStyle } from "./golfLaunchOptions";
import { BLOCK_CELL, BlockField, BlockType, isBlockTheme, type BlockClosest } from "./blockField";
import { sculptEnabledForTheme, sculptOffset } from "./hq/groundSculpt";
import { placeSetPieces, teeRiseOf, type SetPieceLayout } from "./holeSetPieces";
import { courseTeeShares, placeForwardTees, TEE_BENCH_FLAT, TEE_BOX_HALF_LENGTH, TEE_BOX_HALF_WIDTH, type ForwardTee } from "./courseTees";
import { buildBlockWorld, type BuiltBlockWorld } from "./blockWorld";
import { applyCartoonTurf } from "./cartoonTurf";
import { getSeason } from "./golfLaunchOptions";

type SegSample = {
  x: number;
  z: number;
  t: number; // 0 at tee, 1 at green
  tx: number; // unit tangent x
  tz: number; // unit tangent z
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / Math.max(1e-5, e1 - e0));
  return t * t * (3 - 2 * t);
}

function srgb(c: number): number { return Math.pow(clamp01(c), 2.2); }
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Deterministic smooth 2D trigonometric FBM noise in [-1, 1]. */
function fbm2(x: number, z: number, seed: number): number {
  const s1 = Math.sin(x * 0.037 + seed * 1.7) * Math.cos(z * 0.033 - seed * 0.9);
  const s2 = Math.sin((x * 0.071 - z * 0.059) + seed * 2.3) * 0.5;
  const s3 = Math.cos((x * 0.131 + z * 0.117) - seed * 3.1) * 0.25;
  return (s1 + s2 + s3) / 1.75;
}

/** Whether the offset (dx, dz) is longer than r. */
function beyond(dx: number, dz: number, r: number): boolean {
  return dx * dx + dz * dz > r * r;
}

/**
 * Analytical 3D golf course heightfield & surface classifier.
 * Used identically by the high-res terrain mesh, foliage placement, and ball physics.
 */
export class CourseField {
  readonly hole: GolfHoleSpec;
  readonly theme: CourseThemeId;
  readonly layout: CourseLayoutProfile;
  readonly waterLevel: number;
  readonly samples: SegSample[];
  /** The centre line's segments in runs of eight, each with a circle round it (see closestOnCenterline). */
  private segRuns: { from: number; to: number; cx: number; cz: number; r: number }[] | null = null;
  private segLast = 0;
  readonly teeHeading: number; // radians, angle of initial fairway direction
  readonly pinPos: [number, number];
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** The Block World around the hole (the two block courses only). */
  readonly block: BlockField | null;
  /** The shape of the land the hole is laid over (not in a Block World, whose land is its blocks). */
  readonly landform: Landform | null;
  /** How far the tee stands above its ground on top of something tall (holeSetPieces.ts); 0 on an ordinary tee. */
  readonly teeRise: number;
  private readonly along: Float32Array;
  /** The mown shape of the hole. */
  private readonly shape: FairwayShape | null;
  /** How much wider than its drawn shape the fairway is cut on each side (left, right) at each sample of the line: see fitFairway. */
  private fwExtra: [Float32Array, Float32Array] | null = null;
  private readonly seed: number;
  /**
   * The tees ahead of the back tee (Yellow, Blue, Red: courseTees.ts), each where the hole's ground
   * lets a tee box stand. Outside a Block World each is a level bench cut into the land, mown as a tee.
   */
  forwardTees: readonly ForwardTee[] = [];

  readonly ridgeStudy: boolean;
  private readonly ridgeStudio: boolean;
  private readonly studyTrap?: GolfHoleSpec["bunkers"][number];

  constructor(hole: GolfHoleSpec, theme: CourseThemeId, summerStudy: boolean | "studio" = false) {
    // The original landscape trial preserves play surfaces. Studio adds
    // playable bunkers and is selected explicitly by the summer game.
    this.ridgeStudy = !!summerStudy && theme === "autumn-ridge" && hole.holeNumber === 1;
    this.ridgeStudio = this.ridgeStudy && summerStudy === "studio";
    // The land comes first: it decides how high the tee and the green stand, and everything that
    // reads those heights from the hole reads the shaped ones.
    // (the corridor first: three times the real fairway's width, and what stood beside it moved out with it)
    const seed = hole.holeNumber * 13.7 + (theme.charCodeAt(0) % 17);
    const wide = hole.skyIslands ? null : widenHole(hole, seed);
    if (wide) hole = wide.hole;
    this.shape = wide ? wide.shape : null;
    if (this.ridgeStudy) {
      // Preserve the line into the green. Turn the front trap across the
      // approach and narrow its short axis, leaving a lower escape on the right.
      const distance = (b: GolfHoleSpec["bunkers"][number]) =>
        Math.hypot(b.x - hole.greenPos[0], b.z - hole.greenPos[1]);
      const front = [...hole.bunkers].sort((a, b) => distance(a) - distance(b))[0];
      if (front) {
        const trap = { ...front, rx: front.rx * 0.89, rz: front.rz * 1.12, rot: -1.11, depth: 1.63 };
        this.studyTrap = trap;
        hole = { ...hole, bunkers: hole.bunkers.map(b => b === front ? trap : b) };
      }
    }
    this.landform = hole.skyIslands || isBlockTheme(theme) ? null : designLandform(hole, theme);
    if (this.landform) hole = { ...hole, teeElevation: this.landform.teeY, greenElevation: this.landform.greenY };
    // A tee on top of something tall (a tree, a tower): the land is as it was, and the tee's pad
    // stands that much above it on a pillar of its own.
    this.teeRise = hole.skyIslands || isBlockTheme(theme) ? 0 : teeRiseOf(theme, hole.holeNumber);
    if (this.teeRise > 0) hole = { ...hole, teeElevation: hole.teeElevation + this.teeRise };
    if (this.ridgeStudio) hole = { ...hole, bunkers: [...hole.bunkers, ...ridgeTraps] };
    this.hole = hole;
    this.theme = theme;
    this.layout = resolveCourseLayout(theme, hole);
    this.waterLevel = hole.waterLevel ?? -1.35;
    this.seed = seed;

    // Build smooth Catmull-Rom spline along hole waypoints
    const pts = hole.waypoints.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5);
    const count = 36;
    const samples: SegSample[] = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const len = Math.hypot(tan.x, tan.z) || 1;
      samples.push({ x: p.x, z: p.z, t, tx: tan.x / len, tz: tan.z / len });
    }
    this.samples = samples;
    // how far along the hole each sample is, by distance (the spline's own parameter gives every
    // stretch between two waypoints the same share, however long it is)
    this.along = new Float32Array(samples.length);
    for (let i = 1; i < samples.length; i++) this.along[i] = this.along[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z);
    const total = this.along[samples.length - 1] || 1;
    for (let i = 0; i < samples.length; i++) this.along[i] /= total;

    // Initial tee heading
    const s0 = samples[0];
    const s1 = samples[Math.min(3, samples.length - 1)];
    this.teeHeading = Math.atan2(s1.x - s0.x, -(s1.z - s0.z));

    const off = hole.pinOffset ?? [0, 0];
    this.pinPos = [hole.greenPos[0] + off[0], hole.greenPos[1] + off[1]];

    // Compute generous terrain bounds covering the entire hole + framing hills
    let minX = hole.teePos[0];
    let maxX = hole.teePos[0];
    let minZ = hole.teePos[1];
    let maxZ = hole.teePos[1];
    for (const s of samples) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
    }
    // (room beside the corridor for the land that frames it)
    const beside = Math.max(hole.skyIslands ? 138 : 96, hole.fairwayWidth * 0.5 + 64);
    const bounds = { minX: minX - beside, maxX: maxX + beside, minZ: minZ - 110, maxZ: maxZ + 44 };
    // a pond is whole, with its banks: never cut through by the edge of the land
    if (!isBlockTheme(theme)) {
      for (const w of hole.waterHazards) {
        if (w.kind === "bay") continue;
        const r = Math.max(w.rx, w.rz) * 1.3 + 26;
        bounds.minX = Math.min(bounds.minX, w.x - r);
        bounds.maxX = Math.max(bounds.maxX, w.x + r);
        bounds.minZ = Math.min(bounds.minZ, w.z - r);
        bounds.maxZ = Math.max(bounds.maxZ, w.z + r);
      }
    }
    this.bounds = bounds;

    this.block =
      isBlockTheme(theme) && hole.blockBiome
        ? new BlockField({
            hole,
            bounds: this.bounds,
            waterLevel: this.waterLevel,
            seed: this.seed,
            closest: (x, z) => this.closestOnCenterline(x, z),
            ground0: (x, z, cl) => this.corridorGround(x, z, cl),
            greenNorm: (x, z) => this.greenNormDist(x, z),
            bunkerNorm: (x, z) => {
              let m = 9;
              for (const b of hole.bunkers) m = Math.min(m, this.bunkerNormDist(x, z, b));
              return m;
            },
            waterNorm: (x, z) => {
              let m = 9;
              for (const w of hole.waterHazards) m = Math.min(m, this.waterNormDist(x, z, w));
              return m;
            },
            pointAt: (t) => samples[Math.max(0, Math.min(samples.length - 1, Math.round(t * (samples.length - 1))))],
            sculpt: (x, z, h, cl) => this.sculptBlock(x, z, h, cl),
          })
        : null;
    this.fitFairway();
    this.hole = { ...this.hole, features: this.featuresOnTurf() };
    // (last: the tees are set out on the hole as it now lies, and their benches cut into that land)
    this.forwardTees = placeForwardTees(this, courseTeeShares(theme));
  }

  /**
   * The hole's features where they can stand. The layout put them beside the fairway it knew; the
   * hole has since been widened and its water shaped, and a treasure chest, a robot or a piñata's
   * frame could find itself in a pond, in a bunker, on the green or across the bridge. Such a one
   * moves to the nearest turf. (What hangs in the air - a rainbow, a warp ring, an asteroid, a UFO -
   * may hang over anything: it stays.)
   */
  private featuresOnTurf(): GolfHoleSpec["features"] {
    const own = this.hole.features;
    if (own.length === 0) return own;
    const span = courseBridgeSpan(this);
    const offBridge = (x: number, z: number): boolean => {
      if (!span) return true;
      const dx = span.bx - span.ax;
      const dz = span.bz - span.az;
      const u = Math.max(0, Math.min(1, ((x - span.ax) * dx + (z - span.az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - (span.ax + dx * u), z - (span.az + dz * u)) > 6;
    };
    const standable = (x: number, z: number): boolean => {
      const surf = this.sampleSurface(x, z);
      return (surf === "fairway" || surf === "semi" || surf === "rough") && this.sampleHeight(x, z) > this.waterLevel + 0.4 && offBridge(x, z);
    };
    const placed: { x: number; z: number }[] = [];
    return own.map((f) => {
      let spot = { x: f.x, z: f.z };
      const aloft = f.kind === "rainbow" || f.kind === "warp-ring" || f.kind === "asteroid" || f.kind === "ufo";
      if (!aloft && !standable(f.x, f.z)) {
        search: for (let r = 3; r <= 48; r += 3) {
          for (let k = 0; k < 16; k++) {
            const x = f.x + Math.cos((k * Math.PI) / 8) * r;
            const z = f.z + Math.sin((k * Math.PI) / 8) * r;
            // (with a little room round it: not on the very edge of the water, nor on top of another feature)
            if (!standable(x, z) || !standable(x + 1.5, z) || !standable(x - 1.5, z) || !standable(x, z + 1.5) || !standable(x, z - 1.5)) continue;
            if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) continue;
            spot = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 };
            break search;
          }
        }
      }
      placed.push(spot);
      return spot.x === f.x && spot.z === f.z ? f : { ...f, x: spot.x, z: spot.z };
    });
  }

  /**
   * No stretch of a hole is a neck. Where sand or water takes the middle of the fairway, or a pond
   * or the sea takes one side of it, the fairway is cut wider on the side that has room, until
   * there is a fair width of it to play to (or the corridor's floor ends).
   */
  private fitFairway(): void {
    const shape = this.shape;
    if (!shape) return;
    const S = this.samples;
    const n = S.length;
    const hole = this.hole;
    const par3 = hole.par === 3;
    const hw = hole.fairwayWidth * 0.5;
    const target = par3 ? Math.min(36, hw * 0.85) : Math.max(50, hw * 1.1);
    const extra: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
    this.fwExtra = extra;
    for (let pass = 0; pass < 3; pass++) {
      const add = [new Float32Array(n), new Float32Array(n)];
      let any = false;
      for (let i = 0; i < n; i++) {
        const u = this.along[i];
        const toGreen = (1 - u) * hole.distanceM;
        if (u < shape.start + (par3 ? 12 : 46) / hole.distanceM || toGreen < hole.greenRadius + 12) continue;
        // (toward the green the fairway necks in of itself: ask less of it there)
        const want = target * (0.72 + 0.28 * smoothstep(hole.greenRadius + 14, hole.greenRadius + 60, toGreen));
        const s = S[i];
        const got = [0, 0];
        const room: number[][] = [[], []];
        for (let k = 0; k < 2; k++) {
          const sg = k === 0 ? -1 : 1;
          const edge = shape.half(u, sg) + extra[k][i];
          let gain = 0;
          for (let d = 1; d <= hw + 12; d += 2) {
            const surf = this.sampleSurface(s.x - s.tz * d * sg, s.z + s.tx * d * sg);
            if (surf === "fairway") got[k] += 2;
            else if (d > edge && d <= hw + 3 && (surf === "semi" || surf === "rough")) gain += 2;
            if (d > edge) room[k].push(gain);
          }
        }
        const short = want - got[0] - got[1];
        if (short <= 1) continue;
        const max0 = room[0][room[0].length - 1] ?? 0;
        const max1 = room[1][room[1].length - 1] ?? 0;
        if (max0 + max1 <= 0) continue;
        for (let k = 0; k < 2; k++) {
          const need = (short * (k === 0 ? max0 : max1)) / (max0 + max1);
          if (need <= 0) continue;
          let e = 0;
          while (e < room[k].length - 1 && room[k][e] < need) e++;
          add[k][i] = (e + 1) * 2;
          any = true;
        }
      }
      if (!any) break;
      // a bay in the fairway's edge, not a notch: carried along the hole and eased off
      for (let k = 0; k < 2; k++) {
        let a = add[k];
        for (let r = 0; r < 2; r++) {
          const b = new Float32Array(n);
          for (let i = 0; i < n; i++) b[i] = Math.max(a[i], 0.7 * (a[i - 1] ?? 0), 0.7 * (a[i + 1] ?? 0));
          a = b;
        }
        // (and rounded: the bulge has no corners)
        for (let r = 0; r < 2; r++) {
          const b = new Float32Array(n);
          for (let i = 0; i < n; i++) b[i] = 0.25 * (a[i - 1] ?? a[i]) + 0.5 * a[i] + 0.25 * (a[i + 1] ?? a[i]);
          a = b;
        }
        for (let i = 0; i < n; i++) extra[k][i] += a[i];
      }
    }
  }

  /** Elevation of the fairway line itself at parameter t (a Block World tee stands above it on a tower). */
  private baseElevation(t: number): number {
    if (this.landform) return this.landform.profile(this.alongOf(t));
    const teeBase = this.hole.teeElevation - (this.hole.blockTower ?? 0);
    if (this.theme === "block-kingdom" || this.theme === "block-valley") {
      // Dramatic downhill voxel valley / canyon: drop off the elevated tee deck into a rolling valley,
      // then climb subtly onto a sculpted elevated green plateau!
      const drop = smoothstep(0.0, this.theme === "block-valley" ? 0.32 : 0.36, t);
      const valley = lerp(teeBase, this.hole.greenElevation - (this.theme === "block-valley" ? 2.6 : 2.2), drop);
      const greenRise = smoothstep(0.74, 1.0, t) * (this.theme === "block-valley" ? 4.2 : 4.4);
      const midWave = Math.sin(t * Math.PI * 2.4 + this.seed * 0.6) * (this.theme === "block-valley" ? 3.2 : 2.9) * Math.sin(t * Math.PI);
      return valley + greenRise + midWave;
    }
    return lerp(teeBase, this.hole.greenElevation, smoothstep(0.0, 1.0, t));
  }

  /**
   * Where along the hole a point takes its land from. On the fairway, where it is. Off to the side
   * of the green's end of the hole it is the green's own level (a green stands on a site wider than
   * itself, and beyond it the nearest point of the line flickers between the last few metres).
   */
  private landT(cl: { t: number; dist: number }): number {
    const u = this.alongOf(cl.t);
    const off = smoothstep(this.hole.fairwayWidth * 0.45, this.hole.fairwayWidth * 0.5 + 16, cl.dist);
    return u + (1 - u) * smoothstep(0.86, 0.95, u) * off;
  }

  /** The spline parameter t as a share of the hole's length. */
  private alongOf(t: number): number {
    const f = Math.max(0, Math.min(1, t)) * (this.along.length - 1);
    const i = Math.min(this.along.length - 2, Math.floor(f));
    return this.along[i] + (this.along[i + 1] - this.along[i]) * (f - i);
  }

  /** The smooth ground of the playing corridor: base elevation plus the fairway's own roll. */
  private corridorGround(x: number, z: number, cl: BlockClosest): number {
    // A fairway that is alive: broad swells you walk up and over, swales and humps of a few tens of
    // metres between them, and only a little fine texture on top. (On a full-size hole the one long
    // roll from tee to green was a third of a kilometre from crest to crest — the fairway read as a
    // flat ribbon.) How strongly it rolls follows the hole's own relief.
    const rollAmp = Math.min(1.9, Math.max(0.65, this.hole.hillAmplitude / 8.5));
    const h =
      this.landLevel(cl) +
      Math.sin(cl.t * Math.PI * 2.5 + this.seed * 0.4) * 0.85 * Math.sin(cl.t * Math.PI) +
      fbm2(x * 0.045, z * 0.045, this.seed + 7.7) * 1.55 * rollAmp +
      fbm2(x * 0.115, z * 0.115, this.seed + 3.1) * 0.75 * rollAmp +
      fbm2(x * 0.55, z * 0.55, this.seed) * 0.22;
    const tower = this.hole.blockTower ?? 0;
    if (this.landform || tower <= 0) return h;
    // A Block World tee stands on a tower: on a hole that climbs, the ground does not rise up round
    // the tower's foot and bury it, and beyond the foot it comes up no faster than one walks a hill.
    const teeD = Math.hypot(x - this.hole.teePos[0], z - this.hole.teePos[1]);
    return Math.min(h, this.hole.teeElevation - tower * 0.7 + Math.max(0, teeD - (33 + tower * 0.5)) * 0.2);
  }

  /**
   * The level the land beside a point of the line of play stands at, before its roll. Away from the
   * line the land follows the hole's shape only broadly: where along the hole a far-off point "is"
   * jumps about (inside a dogleg, beyond the green), and the ground must not.
   */
  private landLevel(cl: { t: number; dist: number }): number {
    const lf = this.landform;
    if (!lf) return this.baseElevation(cl.t);
    const tl = this.landT(cl);
    const hw = this.hole.fairwayWidth * 0.5;
    return lerp(lerp(lf.profile(tl), lf.broad(tl), smoothstep(hw + 8, hw + 60, cl.dist)), lf.mean, smoothstep(hw + 50, hw + 110, cl.dist));
  }

  /** Closest point on the fairway centerline spline. */
  closestOnCenterline(x: number, z: number): {
    dist: number;
    t: number;
    alongX: number;
    alongZ: number;
    tx: number;
    tz: number;
  } {
    // Asked of every texel of the ground maps and every step of a ball: the segments are kept in
    // runs of eight with a circle round each, a run that cannot hold anything nearer than the best
    // so far is passed over whole, and the run that held the answer last time is looked at first
    // (the next question is nearly always about a spot close by). The answer is the one a walk
    // along every segment gives: the nearest point, and of equally near ones the first.
    const S = this.samples;
    let runs = this.segRuns;
    if (!runs) {
      runs = [];
      for (let from = 0; from < S.length - 1; from += 8) {
        const to = Math.min(S.length - 1, from + 8);
        let cx = 0;
        let cz = 0;
        for (let k = from; k <= to; k++) {
          cx += S[k].x;
          cz += S[k].z;
        }
        cx /= to - from + 1;
        cz /= to - from + 1;
        let r = 0;
        for (let k = from; k <= to; k++) r = Math.max(r, Math.hypot(S[k].x - cx, S[k].z - cz));
        runs.push({ from, to, cx, cz, r });
      }
      this.segRuns = runs;
    }
    let bestD2 = Infinity;
    let bestI = 0;
    let bestU = 0;
    const first = this.segLast < runs.length ? this.segLast : 0;
    let bestRun = first;
    for (let q = -1; q < runs.length; q++) {
      if (q === first) continue;
      const g = q < 0 ? first : q;
      const run = runs[g];
      if (q >= 0) {
        const out = Math.hypot(x - run.cx, z - run.cz) - run.r - 1e-6;
        if (out > 0 && out * out > bestD2) continue;
      }
      for (let i = run.from; i < run.to; i++) {
        const a = S[i];
        const b = S[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const l2 = dx * dx + dz * dz;
        const u = l2 > 1e-6 ? clamp01(((x - a.x) * dx + (z - a.z) * dz) / l2) : 0;
        const px = a.x + dx * u;
        const pz = a.z + dz * u;
        const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (d2 < bestD2 || (d2 === bestD2 && i < bestI)) {
          bestD2 = d2;
          bestI = i;
          bestU = u;
          bestRun = g;
        }
      }
    }
    this.segLast = bestRun;
    const a = S[bestI];
    const b = S[Math.min(S.length - 1, bestI + 1)];
    return {
      dist: Math.sqrt(bestD2),
      t: a.t + (b.t - a.t) * bestU,
      alongX: a.x + (b.x - a.x) * bestU,
      alongZ: a.z + (b.z - a.z) * bestU,
      tx: lerp(a.tx, b.tx, bestU),
      tz: lerp(a.tz, b.tz, bestU),
    };
  }

  /** Normalized distance inside organic kidney-shaped green (<= 1 is on green). */
  greenNormDist(x: number, z: number): number {
    const dx = x - this.hole.greenPos[0];
    const dz = z - this.hole.greenPos[1];
    const ang = Math.atan2(dz, dx);
    const organic = greenReach(ang, this.seed);
    const r = Math.hypot(dx, dz);
    return r / (this.hole.greenRadius * organic);
  }

  /** Normalized distance inside a rotated organic bunker (<= 1 is in sand). */
  private bunkerNormDist(x: number, z: number, b: { x: number; z: number; rx: number; rz: number; rot?: number }): number {
    const dx = x - b.x;
    const dz = z - b.z;
    const c = Math.cos(-(b.rot ?? 0));
    const s = Math.sin(-(b.rot ?? 0));
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    // Bend the sand outline and the physical bowl in the same local coordinates.
    if (b === ridgeTraps[0]) {
      return ridgeSandDistance(lx / b.rx, lz / b.rz);
    }
    if (b === ridgeTraps[1]) {
      // The forward tongue tapers to zero at either end of the trap.
      // Keep the lie boundary and excavated face on one contour.
      const u = lx / b.rx, v = lz / b.rz;
      const tongue = 0.29 * Math.exp(-(((u + 0.17) / 0.64) ** 2));
      return Math.hypot(u, v + tongue * smoothstep(0.06, 0.72, v));
    }
    const ang = Math.atan2(lz, lx);
    const wobble = bunkerReach(ang, b);
    return Math.hypot(lx / (b.rx * wobble), lz / (b.rz * wobble));
  }

  /** Normalized distance inside a water hazard (<= 1 is in water). */
  private waterNormDist(x: number, z: number, w: { x: number; z: number; rx: number; rz: number; rot?: number }): number {
    const dx = x - w.x;
    const dz = z - w.z;
    const c = Math.cos(-(w.rot ?? 0));
    const s = Math.sin(-(w.rot ?? 0));
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const ang = Math.atan2(lz, lx);
    const wobble = waterReach(ang, w);
    return Math.hypot(lx / (w.rx * wobble), lz / (w.rz * wobble));
  }

  /** The hole's set pieces. (First asked for as the forward tees are placed, so they stand where they would without them.) */
  standing(): SetPieceLayout {
    return placeSetPieces(this);
  }

  /** True if (x, z) lies on the sculpted raised tee box pad, or on the box of a forward tee. */
  isOnTeeBox(x: number, z: number): boolean {
    return this.teeSd(x, z) <= 0;
  }

  private teeSd(x: number, z: number): number {
    const dx = x - this.hole.teePos[0];
    const dz = z - this.hole.teePos[1];
    const c = Math.cos(-this.teeHeading);
    const s = Math.sin(-this.teeHeading);
    const back = Math.max(Math.abs(dx * c - dz * s) - 4.4, Math.abs(dx * s + dz * c) - 5.6);
    return Math.min(back, this.forwardTeeSd(x, z));
  }

  /** How far (x, z) is outside the nearest forward tee's box (m; negative inside it; a long way off where the hole has none). */
  private forwardTeeSd(x: number, z: number): number {
    let sd = 1e3;
    for (const t of this.forwardTees) {
      if (!t.bench) continue;
      const dx = x - t.x;
      const dz = z - t.z;
      sd = Math.min(sd, Math.max(Math.abs(dx * t.tz - dz * t.tx) - TEE_BOX_HALF_WIDTH, Math.abs(dx * t.tx + dz * t.tz) - TEE_BOX_HALF_LENGTH));
    }
    return sd;
  }

  /** Classify the golf surface at (x, z). */
  sampleSurface(x: number, z: number): CourseSurface {
    if (this.hole.skyIslands && skyHeight(x,z,this.hole.holeNumber) < 48) return "water";
    if (this.isOnTeeBox(x, z)) return "tee";

    const gNorm = this.greenNormDist(x, z);
    if (gNorm <= 1.0) return "green";
    if (gNorm <= 1.0 + 2.3 / this.hole.greenRadius) return "fringe";

    for (const b of this.hole.bunkers) {
      if (this.bunkerNormDist(x, z, b) <= 1.0) return "bunker";
    }

    for (const w of this.hole.waterHazards) {
      if (this.waterNormDist(x, z, w) <= 1.0) return "water";
    }

    const cl = this.closestOnCenterline(x, z);
    // the fairway, and the first cut round it; where the land drops to sea or chasm that begins at the corridor's edge
    const localHalfFw = this.hole.fairwayWidth * 0.5;
    const sd = this.fairwaySd(x, z, cl);
    if (sd <= 0) return "fairway";
    if (this.shape && sd <= SEMI_WIDTH) return "semi";

    if (this.block && this.block.blend(x, z, cl) > 0.5) {
      // lava, the void under an island in the sky, and anything under the sea all cost a stroke
      const c = this.block.at(x, z);
      if (c.type === BlockType.Lava || c.type === BlockType.Void || c.land < this.waterLevel + 0.2) return "water";
    }

    // Architectural coastal / island / chasm outer drop-offs
    const side = (x - cl.alongX) * (-cl.tz) + (z - cl.alongZ) * cl.tx;
    const coastWobble = 6 * fbm2(x * 0.6, z * 0.6, this.seed + 5);
    const tl = this.layout.terrain;
    if (tl === "coastal-right" && side > localHalfFw + 12) {
      if (side + coastWobble > localHalfFw + 18) return "water";
    } else if (tl === "coastal-left" && -side > localHalfFw + 12) {
      if (-side + coastWobble > localHalfFw + 18) return "water";
    } else if ((tl === "island-atoll" || this.hole.coastal) && cl.dist > localHalfFw + 16) {
      if (cl.dist + coastWobble > localHalfFw + 23) return "water";
    }

    const h = this.sampleHeight(x, z);
    if (h > Math.max(this.hole.teeElevation, this.hole.greenElevation) + 12.5) {
      return "cliff";
    }
    return "rough";
  }

  /**
   * How far a point is outside the fairway (m; negative inside it). Up to `SEMI_WIDTH` outside is
   * the first cut — and so are the mown walk from the tee to the fairway's nose and the collars the
   * fairway leaves round its bunkers and ponds, which this returns as distances within that band.
   */
  fairwaySd(x: number, z: number, cl = this.closestOnCenterline(x, z)): number {
    const shape = this.shape;
    if (!shape) {
      const halfFw = this.hole.fairwayWidth * 0.5;
      const edgeWobble = 1.6 * Math.sin(cl.t * 14 + this.seed) + 0.9 * Math.cos(cl.t * 25 - this.seed);
      const teeFade = smoothstep(0.02, 0.11, cl.t);
      const greenFade = smoothstep(0.99, 0.88, cl.t);
      const main = cl.dist - Math.max(5.5, (halfFw + edgeWobble) * (0.68 + 0.32 * teeFade * greenFade));
      if (!this.hole.skyIslands) return main;
      return Math.min(main, alternateFairway(this.hole.holeNumber,x,z));
    }
    let sd = this.openFairwaySd(x, z, cl);
    // collars of longer grass round the sand and the water the fairway passes
    if (sd < SEMI_WIDTH - 0.5) {
      // (a hazard further off than its collar reaches is passed over unmeasured: this is asked of
      //  every texel of the ground maps, a million times a hole)
      for (const b of this.hole.bunkers) {
        if (beyond(x - b.x, z - b.z, 1.9 * Math.max(b.rx, b.rz))) continue;
        const bn = this.bunkerNormDist(x, z, b);
        if (bn < 1.55) sd = Math.max(sd, Math.min(SEMI_WIDTH - 0.5, 1 + (1.55 - bn) * 7));
      }
      for (const w of this.hole.waterHazards) {
        if (w.kind === "bay") continue;
        if (beyond(x - w.x, z - w.z, 1.56 * Math.max(w.rx, w.rz))) continue;
        const wn = this.waterNormDist(x, z, w);
        const collar = this.waterCollar(w);
        if (wn < collar) sd = Math.max(sd, Math.min(SEMI_WIDTH - 0.5, 1 + (collar - wn) * 9));
      }
    }
    return sd;
  }

  // Ridge 10 has a broad pond oblique to the approach. Mow closer to its
  // banks on both the lie map and the visible turf, keeping the carry intact.
  private waterCollar(w: { z: number }): number {
    return this.theme === "autumn-ridge" && this.hole.holeNumber === 10 && w.z < -250 ? 1.12 : 1.28;
  }

  /** `fairwaySd` of a hole with a mown shape, before the collars round its sand and water (`drawn`: for the eye, see drawnFairwaySd). */
  private openFairwaySd(x: number, z: number, cl: ReturnType<CourseField["closestOnCenterline"]>, drawn = false): number {
    const shape = this.shape;
    if (!shape) return cl.dist;
    const u = this.alongOf(cl.t);
    const side = (x - cl.alongX) * -cl.tz + (z - cl.alongZ) * cl.tx;
    const halfOn = (s: -1 | 1): number => {
      const half = shape.half(u, s);
      if (half <= 0 || !this.fwExtra) return half;
      const e = this.fwExtra[s < 0 ? 0 : 1];
      const f = Math.max(0, Math.min(1, cl.t)) * (e.length - 1);
      const i = Math.min(e.length - 2, Math.floor(f));
      return half + e[i] + (e[i + 1] - e[i]) * (f - i);
    };
    let half: number;
    // (behind the green the two edges of the fairway meet on the line of play, each as wide as it is:
    //  drawn, the one goes over into the other instead of ending in a step)
    const turn = drawn && cl.dist > 0.01 ? side / cl.dist : side < 0 ? -1 : 1;
    if (Math.abs(turn) < 0.35) {
      const k = smoothstep(-0.35, 0.35, turn);
      half = halfOn(-1) * (1 - k) + halfOn(1) * k;
    } else half = halfOn(turn < 0 ? -1 : 1);
    // (short of the fairway's nose the distance is to its tip, so the first cut rounds the nose)
    let sd = half > 0 ? cl.dist - half : Math.hypot(cl.dist, Math.max(0, shape.start - u) * this.hole.distanceM);
    // the walk from the tee to where the fairway begins
    if (drawn) {
      // (the same walk as an even distance to its edge, rounded off at its end)
      if (sd > 0) sd = Math.min(sd, SEMI_WIDTH - shape.walkHalf + Math.hypot(cl.dist, Math.max(0, u - shape.walkEnd) * this.hole.distanceM));
    } else if (sd > 0 && u < shape.walkEnd && cl.dist < shape.walkHalf) sd = Math.min(sd, 2 + (4 * cl.dist) / shape.walkHalf);
    return sd;
  }

  /**
   * The mown edge as the Realistic renderer draws it: the same line as `fairwaySd` (whose sign is what
   * the ball lies on), but a distance that runs evenly across it. Round a bunker `fairwaySd` leaps from
   * deep inside the fairway to a metre outside it, and a leap read off a map of the ground can only be
   * drawn in that map's squares: the collar's edge ran in steps. Here the collar is itself a distance in
   * metres, and where it meets the fairway's own edge the two run together in a curve a mower can
   * follow, instead of leaving a thorn of fairway between them.
   */
  private drawnFairwaySd(x: number, z: number, cl: ReturnType<CourseField["closestOnCenterline"]>): number {
    const shape = this.shape;
    if (!shape) return this.fairwaySd(x, z, cl);
    let sd = this.openFairwaySd(x, z, cl, true);
    const most = SEMI_WIDTH - 0.5;
    const join = (collar: number): void => {
      const c = Math.min(most, collar);
      const k = 4.5 * (1 - smoothstep(1.5, 5.5, Math.max(sd, c)));
      const h = k > 0.01 ? Math.max(0, k - Math.abs(sd - c)) / k : 0;
      sd = Math.max(sd, c) + h * h * k * 0.25;
    };
    for (const b of this.hole.bunkers) {
      if (beyond(x - b.x, z - b.z, 1.9 * Math.max(b.rx, b.rz) + 14)) continue;
      const bn = this.bunkerNormDist(x, z, b);
      join(bn > 0.1 ? Math.hypot(x - b.x, z - b.z) * (1.55 / bn - 1) : most);
    }
    for (const w of this.hole.waterHazards) {
      if (w.kind === "bay") continue;
      if (beyond(x - w.x, z - w.z, 1.56 * Math.max(w.rx, w.rz) + 14)) continue;
      const wn = this.waterNormDist(x, z, w);
      join(wn > 0.1 ? Math.hypot(x - w.x, z - w.z) * (this.waterCollar(w) / wn - 1) : most);
    }
    // ... and where a collar runs up against the fringe it is rounded off, not drawn out to a point
    const near = 1 - smoothstep(3, 6, sd);
    if (near > 0) {
      const fringe = (this.greenNormDist(x, z) - 1) * this.hole.greenRadius - 2.3;
      const h = Math.max(0, 4 - Math.abs(sd - fringe)) / 4;
      sd += (Math.min(sd, fringe) - h * h - sd) * near;
    }
    return sd;
  }

  /** Analytical smooth 3D terrain elevation at (x, z). */
  sampleHeight(x: number, z: number): number {
    let h = this.landHeight(x, z);

    // 6. Recessed Sand Bunkers with raised sunlit grass lip. On sloping land a bunker is benched in:
    // the ground round it is drawn toward the level of its middle, so the sand lies on a shelf.
    // (a greenside bunker is cut into the green's own shoulder, its rim a step below the putting
    //  surface: benched at the level of the land a few metres out, which may lie metres higher or
    //  lower, it drew the edge of the green up or down with it)
    if (!this.bunkerLevels) {
      this.bunkerLevels = this.hole.bunkers.map((b) => {
        const fromGreen = (this.greenNormDist(b.x, b.z) - 1) * this.hole.greenRadius - Math.max(b.rx, b.rz);
        return lerp(this.hole.greenElevation - 0.1, this.landHeight(b.x, b.z), smoothstep(3, 14, fromGreen));
      });
      // (the sand keeps a little of the land's own lie, but not where the land folds under it: inside a
      //  dogleg the nearest point of the line leaps from one leg to the other, and the ground with it)
      this.bunkerBench = this.hole.bunkers.map((b) => {
        // At the outer valley switchbacks a tiny change in position can change the
        // nearest fairway segment. Seat the whole trap on one continuous bench.
        if (this.closestOnCenterline(b.x, b.z).dist > this.hole.fairwayWidth * 0.5 + 18) return 1;
        const c = Math.cos(b.rot ?? 0);
        const s = Math.sin(b.rot ?? 0);
        // (how far along the hole the points of its outline lie, just outside the sand)
        const rim = (k: number): number => {
          const a = (k / 32) * Math.PI * 2;
          const r = (1.1 * bunkerReach(a, b)) / Math.hypot(Math.cos(a) / b.rx, Math.sin(a) / b.rz);
          const lx = Math.cos(a) * r;
          const lz = Math.sin(a) * r;
          return this.alongOf(this.closestOnCenterline(b.x + lx * c - lz * s, b.z + lx * s + lz * c).t) * this.hole.distanceM;
        };
        let last = rim(0);
        for (let k = 1; k <= 32; k++) {
          const at = rim(k);
          if (Math.abs(at - last) > 8) return 1;
          last = at;
        }
        return 0.8;
      });
    }
    // (and no bunker's bench reaches onto the putting surface: it is taken up across the fringe)
    let offGreen = -1;
    for (let i = 0; i < this.hole.bunkers.length; i++) {
      const b = this.hole.bunkers[i];
      const bn = this.bunkerNormDist(x, z, b);
      // Cut into the upslope. The near rim stays low to reveal the sand from tee.
      if (this.ridgeStudy && (b === ridgeTraps[0] || b === ridgeTraps[1])) {
        if (bn < 1.8) {
          const face = (b.z - z) / b.rz;
          const highSide = b === ridgeTraps[1];
          const bench = this.bunkerLevels[i] + (highSide ? 0.6 : -0.5) + face * (highSide ? 2.8 : 1.32);
          h = lerp(h, bench, 1 - smoothstep(0.74, 1.8, bn));
          if (highSide) {
            const lip = smoothstep(0.17, 0.68, -face) * (1 - smoothstep(0.02, 0.78, Math.abs(bn - 1.1)));
            h += 0.52 * lip;
          }
          h -= (b.depth ?? 0.7) * (1 - smoothstep(0.47, 1.04, bn));
          h += (0.4 + 0.16 * Math.cos(0.55 * (x - b.x))) * smoothstep(-0.25, 0.77, face) * (1 - smoothstep(0, 0.51, Math.abs(bn - 1.08)));
        }
        continue;
      }
      if (this.landform && bn < 2.1) {
        if (offGreen < 0) offGreen = smoothstep(1, 1 + 2.3 / this.hole.greenRadius, this.greenNormDist(x, z));
        h = lerp(h, this.bunkerLevels[i], (1 - smoothstep(this.bunkerBench[i] === 1 ? 1.55 : 1.05, 2.1, bn)) * this.bunkerBench[i] * offGreen);
      }
      if (bn < 1.55) {
        const parkland = this.theme === "autumn-ridge" || this.theme === "block-kingdom" || this.theme === "block-valley";
        const depth = b.depth ?? ((this.theme === "block-kingdom" || this.theme === "block-valley") ? 1.42 : (parkland ? 1.28 : 0.92));
        if (bn < 1.0) {
          // Smooth bowl recess (deeper sculptural sand bowls on parkland courses)
          const bowl = Math.cos(bn * Math.PI * 0.5);
          h -= depth * (parkland ? Math.pow(bowl, 0.85) : bowl);
        } else if (bn < (parkland ? 1.55 : 1.45)) {
          // Sculpted raised grass lip/berm around bunker rim that catches sun & casts crisp shadows
          const span = parkland ? 0.55 : 0.45;
          const lip = Math.sin(((bn - 1.0) / span) * Math.PI) * (1 - smoothstep(0.65, 1, (bn - 1) / span));
          let lipH = parkland ? 0.54 : 0.28;
          if (parkland) {
            // Subtle asymmetric high-side berm toward the green/outer flank
            const ang = Math.atan2(z - b.z, x - b.x);
            lipH *= 0.82 + 0.36 * (0.5 + 0.5 * Math.sin(ang + this.teeHeading + i * 1.3));
          }
          // (the lip is added after the green has been levelled, so where a greenside bunker's outer
          //  berm reaches onto the putting surface it raised a ridge up to ~28 % steep: it is taken
          //  out across the putting surface and comes back over the fringe)
          if (lipH > 0) {
            const gnLip = this.greenNormDist(x, z);
            const fringeLip = 1 + 2.3 / this.hole.greenRadius;
            if (gnLip < fringeLip) lipH *= smoothstep(1.0, fringeLip, gnLip);
          }
          h += lipH * lip;
        }
      }
    }

    // 7. Carved Water Hazard Basins
    for (const w of this.hole.waterHazards) {
      const wn = this.waterNormDist(x, z, w);
      if (wn < 1.38) {
        const carve = 1 - smoothstep(0.75, 1.35, wn);
        // The soft bank extends past the water boundary. It must not cut
        // through a level tee after the pad has already been built.
        const protect = wn > 1 && wn < 1.35
          ? smoothstep(1, 1.08, wn) * (1 - smoothstep(-1.6, 0, this.teeSd(x, z)))
          : 0;
        h = lerp(h, this.waterLevel - 1.65, carve * (1 - protect));
      }
    }

    if (!this.hole.skyIslands && sculptEnabledForTheme(this.theme)) {
      h += sculptOffset(this.theme, this.hole.holeNumber, x, z, this.surfaceMetrics(x, z, this.sculptMetrics, true));
    }
    // Shape the shared collision and render surface before either is sampled.
    if (this.ridgeStudy) {
      if (this.ridgeStudio) {
        h = sculptRidge(x, -z, h, this.waterLevel);
      } else if (z < -90 && z > -223 && x > -45 && x < 107) {
        const rough = this.surfaceMetrics(x, z, this.sculptMetrics, true);
        const guard = smoothstep(0.5, 5, rough.teeSd) * smoothstep(1.05, 1.4, rough.bunkerNorm);
        const rise = h - this.waterLevel;
        // A low shelf on the near side and two shoulders across the pond.
        // Leave the actual waterline fixed, including shallow playable lies.
        const shelf = smoothstep(0, 1.7, rise) * (1 - smoothstep(2.2, 5, rise));
        const lobe = (u: number, v: number) => Math.exp(-u * u - v * v);
        const far = lobe((x - 11) / 13, (z + 190) / 10) + 1.24 * lobe((x - 61) / 15, (z + 183) / 11);
        const near = lobe((x - 18) / 17, (z + 123) / 7) + lobe((x - 40) / 9, (z + 107) / 6);
        const taper = smoothstep(-223, -210, z) * (1 - smoothstep(-99, -90, z))
          * smoothstep(-45, -30, x) * (1 - smoothstep(90, 107, x));
        h += taper * guard * (0.86 * far * smoothstep(0, 3.5, rise)
          - 0.48 * near * shelf + 0.15 * shelf * Math.sin(x * 0.52 + z * 0.21));
      }
      const b = this.studyTrap;
      if (b && Math.abs(z - b.z) < 3 * Math.max(b.rx, b.rz)) {
        const norm = this.bunkerNormDist(x, z, b);
        const apron = smoothstep(1.05, 1.42, this.greenNormDist(x, z));
        const shoulder = smoothstep(0.74, 1.07, norm) * (1 - smoothstep(1.07, 1.66, norm));
        const face = smoothstep(-0.7, 0.72, (b.x - x) / b.rx + (b.z - z) / b.rz);
        h += 0.46 * shoulder * face * apron;
      }
    }
    return h;
  }

  private sculptMetrics: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };

  private bunkerBench: number[] = [];
  private bunkerLevels: number[] | null = null;

  /** The land itself, before sand and water are cut into it. */
  private landHeight(x: number, z: number): number {
    if (this.hole.skyIslands) return skyHeight(x,z,this.hole.holeNumber);
    const cl = this.closestOnCenterline(x, z);
    const halfFw = this.hole.fairwayWidth * 0.5;

    // 1. Base elevation smoothly interpolated along the hole from tee to green, and the fairway's roll
    // Subtract the same broad ground datum used above, even across a dogleg.
    const baseElev = this.landLevel(cl);
    let h = this.corridorGround(x, z, cl);

    // 2. Architectural outer terrain sculpting per course/hole layout (no uniform corridors!)
    const roughBlend = smoothstep(halfFw * 0.85, halfFw + 26, cl.dist);
    const side = (x - cl.alongX) * (-cl.tz) + (z - cl.alongZ) * cl.tx; // <0 left, >0 right
    const hillWave = 0.5 + 0.5 * fbm2(x * 0.38, z * 0.38, this.seed + 2.1);
    const ridgeBoost = smoothstep(halfFw + 18, halfFw + 68, cl.dist) * this.hole.hillAmplitude * 0.85;
    const tl = this.layout.terrain;
    // Layouts that treat the two flanks of the hole differently used to switch flank exactly on the
    // extended centre line. Beside the fairway that is harmless (both flanks start from zero at its
    // edge), but behind the tee and beyond the green the two shapes met in a sheer wall several metres
    // high. Cross-fade them across a strip narrower than the fairway itself: nothing changes beside
    // the hole, and the wall becomes a slope.
    // A cliff's edge, a shore and a chasm's rim are not ruled parallel to the line of play: they
    // stand back from the corridor by an amount that wanders (headlands and bays), never nearer.
    const rimOut = (0.5 + 0.5 * fbm2(x * 0.021, z * 0.021, this.seed + 11.3)) * 20 + (0.5 + 0.5 * fbm2(x * 0.075, z * 0.075, this.seed + 2.9)) * 6;
    const sideSoft = Math.min(8, halfFw * 0.8);
    const flank = (sgnSide: number): number => smoothstep(-sideSoft, sideSoft, sgnSide);

    if (this.block) {
      // Block World: outside the corridor the ground is columns of whole blocks
      const k = this.block.blend(x, z, cl);
      if (k > 0) {
        const column = this.block.at(x, z);
        // (inside a column that is drawn the ground is its top, and nothing below shapes it again)
        if (column.solid) return column.h;
        h = lerp(h, column.land, k);
      }
      h = this.sculptBlock(x, z, h, cl);
    } else if (tl === "open-links") {
      // Authentic wide-open Scottish links: low rolling coastal dunes, zero corridor walls
      const duneWave = 0.5 + 0.5 * fbm2(x * 0.28, z * 0.28, this.seed + 4.3);
      h += roughBlend * (duneWave * Math.min(4.2, this.hole.hillAmplitude * 0.42) + smoothstep(halfFw + 45, halfFw + 95, cl.dist) * 2.4);
      // Links land is rumpled right up to the mown grass: hummocks and dune ridges begin just
      // beyond the first cut (the corridor's floor is not a lawn), never across the line of play.
      if (this.shape) {
        const hummocks = smoothstep(9, 30, this.fairwaySd(x, z, cl)) * smoothstep(10, 30, cl.dist);
        if (hummocks > 0) {
          const ridge = 1 - Math.abs(fbm2(x * 0.052, z * 0.052, this.seed + 8.8));
          const knuckle = 0.5 + 0.5 * fbm2(x * 0.17, z * 0.17, this.seed + 6.1);
          h += hummocks * (ridge * ridge * 3.3 + knuckle * 1.3 + duneWave * 0.9 - 0.8);
        }
      }
    } else if (tl === "open-meadow") {
      // Wide sunlit Swedish pasture / suburban lawn: open sky, soft distant rolling hills
      const gentle = 0.5 + 0.5 * fbm2(x * 0.22, z * 0.22, this.seed + 1.9);
      h += roughBlend * (gentle * 2.6 + smoothstep(halfFw + 42, halfFw + 92, cl.dist) * 3.8);
    } else if (tl === "courtyard") {
      // Industrial factory yard: flat playable courtyard with low stepped perimeter berms far back
      const berm = smoothstep(halfFw + 32, halfFw + 68, cl.dist) * 4.5;
      // (each step has a riser one could scramble up, a couple of metres deep: rounded off to whole
      //  steps the ground broke in sheer edges, straight through the sand of a bunker that lay there)
      const level = Math.floor(berm / 1.5);
      const stepped = (level + smoothstep(0.35, 0.65, berm / 1.5 - level)) * 1.5;
      h += roughBlend * (hillWave * 1.4 + stepped);
    } else if (tl === "coastal-right" || tl === "coastal-left") {
      // Dramatic ocean cliff on the sea flank, scenic coastal headland on the inland flank
      const seaSide = tl === "coastal-right" ? side : -side;
      const cliffDrop = smoothstep(halfFw + 6, halfFw + 24, seaSide - rimOut);
      const seaStack = Math.max(0, fbm2(x * 0.55, z * 0.55, this.seed + 9.2) - 0.44) * 11;
      const seaH = roughBlend * (hillWave * 2.2 - cliffDrop * (baseElev + 5.2)) + seaStack * smoothstep(halfFw + 30, halfFw + 52, seaSide);
      const inlandDist = -seaSide;
      const headland = smoothstep(halfFw + 14, halfFw + 65, inlandDist) * Math.min(13, this.hole.hillAmplitude * 0.72);
      const inlandH = roughBlend * (hillWave * Math.min(5.5, this.hole.hillAmplitude * 0.35) + headland);
      h += lerp(inlandH, seaH, flank(seaSide));
    } else if (tl === "island-atoll" || this.hole.coastal) {
      // Tropical archipelago / peninsula surrounded by sparkling sea & occasional sea stacks
      const beachDrop = smoothstep(halfFw + 8, halfFw + 26, cl.dist - rimOut);
      const seaStack = Math.max(0, fbm2(x * 0.55, z * 0.55, this.seed + 9.2) - 0.42) * 15;
      h += roughBlend * (hillWave * 3.0 - beachDrop * (baseElev + 4.2)) + seaStack * smoothstep(halfFw + 26, halfFw + 44, cl.dist);
    } else if (tl === "canyon-chasm") {
      // Dramatic stepped voxel/lunar canyon drop-off with distant rim spires
      const chasmDrop = smoothstep(halfFw + 10, halfFw + 28, cl.dist - rimOut);
      const farRim = smoothstep(halfFw + 42, halfFw + 78, cl.dist) * (this.hole.hillAmplitude * 0.85);
      let canyonH = -chasmDrop * (baseElev + 6.5) + farRim * (0.45 + 0.55 * hillWave);
      if (this.theme === "block-valley" || this.theme === "block-kingdom") {
        canyonH = lerp(canyonH, Math.round(canyonH / 1.8) * 1.8, 0.75);
      }
      h += roughBlend * canyonH;
    } else if (tl === "ridge-drop") {
      // Elevated ridge: one side drops into an open scenic valley/lake, opposite side rises into a forested mountain ridge
      const ridgeSide = this.hole.holeNumber % 2 === 1 ? side : -side; // odd holes: ridge right, open left
      const ridgeH = roughBlend * (hillWave * this.hole.hillAmplitude * 0.78 + ridgeBoost * 0.82);
      const drop = smoothstep(halfFw + 8, halfFw + 48, -ridgeSide) * 4.8;
      const valleyH = roughBlend * (hillWave * 2.4 - drop);
      h += lerp(valleyH, ridgeH, flank(ridgeSide));
    } else if (tl === "asymmetric-left" || tl === "asymmetric-right") {
      const hillSide = tl === "asymmetric-left" ? -side : side;
      let outerH = hillWave * this.hole.hillAmplitude * 0.75 + ridgeBoost * 0.75;
      if (this.theme === "block-valley" || this.theme === "block-kingdom") {
        outerH = lerp(outerH, Math.round(outerH / 1.8) * 1.8, 0.65);
      }
      const openH = roughBlend * (hillWave * 2.8 - smoothstep(halfFw + 16, halfFw + 58, -hillSide) * 2.6);
      h += lerp(openH, roughBlend * outerH, flank(hillSide));
    } else {
      // Organic valley with natural breaks (not a symmetric corridor wall)
      const gapMask = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(cl.t * Math.PI * 3.0 + lerp(2.8, 0.5, flank(side)) + this.seed));
      let outerH = (hillWave * this.hole.hillAmplitude * 0.78 + ridgeBoost * 0.72) * gapMask;
      if (this.theme === "block-valley" && roughBlend > 0.35) {
        const terraced = Math.round(outerH / 1.8) * 1.8;
        outerH = lerp(outerH, terraced, smoothstep(0.35, 0.85, roughBlend) * 0.72);
      }
      h += roughBlend * outerH;
    }

    // 2b. The shape of the land beside the hole (a valley's flanks, a ridge's falls, a hillside), and
    // the land coming down to its water: a pond lies in a hollow, not in a pit
    if (this.landform) {
      const seaward = (tl === "coastal-right" && side > 0) || (tl === "coastal-left" && side < 0) || tl === "island-atoll" || tl === "canyon-chasm";
      // (which side one is on changes over a strip, not on a line: behind the tee and beyond the green the two sides meet)
      if (!seaward) h += this.landform.flank(Math.max(0, cl.dist - halfFw), Math.max(-1, Math.min(1, side / 22)), lerp(this.landT(cl), 0.5, smoothstep(halfFw + 55, halfFw + 110, cl.dist)));
      // (banks no steeper than a slope one can walk down, however high the land beside the water stands)
      for (const w of this.hole.waterHazards) {
        if (w.kind === "bay") continue;
        const out = (this.waterNormDist(x, z, w) - 1) * Math.min(w.rx, w.rz);
        const bank = this.waterLevel + 1.3 + Math.max(0, out) * BANK_SLOPE;
        const k = Math.max(5 - Math.abs(h - bank), 0) / 5;
        h = Math.min(h, bank) - k * k * 1.25;
      }
      if (!seaward) h = Math.max(h, this.waterLevel + 0.9);
      // The land is a rectangle with an edge. High ground that ran up to the edge ended there in a
      // ruler-straight crest (the ground beyond falls away): well before the edge the far hills come
      // down to the hole's own level, so what meets the edge is a plain. (Never beside the tee,
      // and never ground that is already low: the sea, a chasm.)
      const b = this.bounds;
      const toEdge = Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
      if (toEdge < 52) {
        const rest = this.landform.mean - 2 + fbm2(x * 0.03, z * 0.03, this.seed + 5.5) * 3;
        if (h > rest) h = lerp(h, rest, (1 - smoothstep(6, 52, toEdge)) * smoothstep(halfFw + 8, halfFw + 36, cl.dist));
      }
    }

    // 3. Extra custom mounds / elevation features
    if (this.hole.mounds) {
      for (const m of this.hole.mounds) {
        const d = Math.hypot(x - m.x, z - m.z);
        if (d < m.radius) {
          const k = 1 - smoothstep(0, m.radius, d);
          h += m.height * k * k;
        }
      }
    }

    // 4. Sculpted Tee Box pad (flat, slightly elevated +0.35m)
    const teeDx = x - this.hole.teePos[0];
    const teeDz = z - this.hole.teePos[1];
    const teeD = Math.hypot(teeDx, teeDz);
    if (this.landform && teeD < 26) {
      // the tee's own site: beside and behind it the ground stays near its level (a tee stands on a
      // shoulder of land, not on a pinnacle); in front it is free to fall away
      const ahead = teeDx * Math.sin(this.teeHeading) - teeDz * Math.cos(this.teeHeading);
      const hold = (1 - smoothstep(9, 26, teeD)) * (1 - smoothstep(1.2, 5.5, ahead));
      // (a tee on top of something tall stands over this ground: the shoulder is at the land's level)
      h = lerp(h, Math.max(h, this.hole.teeElevation - this.teeRise - 1.2 - teeD * 0.1), hold);
    }
    // (a Block World has had its view opened with the rest of its shaping: sculptBlock)
    if (!this.block) h = this.openTeeView(x, z, h);
    // (the top of a tall tee is a broader floor, with room for what stands round a tee, and its
    //  sides fall straight: the thing it stands on is drawn round them, setPieceMeshes.ts)
    const isAutumnRidge = this.theme === "autumn-ridge";
    // Natural rolling fairway undulations & soft flanking containment mounds on Höstparken (zero impact on green)
    if (isAutumnRidge && this.greenNormDist(x, z) > 1.40 && teeD > 12) {
      // Sculpted GSPro-grade rolling fairway waves, swales & flanking containment mounds (fades cleanly before putting green)
      const fwRoll =
        1.18 * Math.sin(x * 0.036 + z * 0.029 + this.seed * 1.7) * Math.cos(x * 0.024 - z * 0.034) +
        0.58 * Math.sin(x * 0.072 - z * 0.064 + this.seed * 3.1);
      const greenFade = smoothstep(1.40, 2.35, this.greenNormDist(x, z));
      const teeFade = smoothstep(12, 28, teeD);
      const flankMound = smoothstep(halfFw * 0.85, halfFw + 13, cl.dist) * (1 - smoothstep(halfFw + 26, halfFw + 52, cl.dist)) *
        (1.65 + 1.45 * (0.5 + 0.5 * Math.sin(x * 0.054 + z * 0.048 + this.seed * 2.4)));
      h += (fwRoll + flankMound) * greenFade * teeFade;
    }
    const padIn = this.teeRise > 0 ? 9.5 : (isAutumnRidge ? 4.7 : 4.5);
    const padOut = this.teeRise > 0 ? 13.5 : (isAutumnRidge ? 7.6 : 10.5);
    if (teeD < padOut + 0.5) {
      const aheadT = teeDx * Math.sin(this.teeHeading) - teeDz * Math.cos(this.teeHeading);
      const bDownhillTee = this.teeRise === 0 && (this.hole.teeElevation > this.hole.greenElevation + 5);
      // Slope the front lip of elevated/downhill tee pads down past +2.4m so the tee never hides the landing area!
      const frontCut = (bDownhillTee && aheadT > 2.2) ? (1 - smoothstep(2.2, 6.0, aheadT)) : 1;
      const teeBlend = (1 - smoothstep(padIn, padOut, teeD)) * frontCut;
      h = lerp(h, this.hole.teeElevation + (isAutumnRidge ? 0.54 : 0.38), teeBlend);
    }
    // 4a. The forward tees: a level bench each, cut into the slope and filled out from it at the
    // height the land had at its middle, as the tees of a real hole step down from the back one.
    for (const t of this.forwardTees) {
      if (!t.bench || beyond(x - t.x, z - t.z, t.edge)) continue;
      h = lerp(h, t.y, 1 - smoothstep(TEE_BENCH_FLAT, t.edge, Math.hypot(x - t.x, z - t.z)));
    }

    // 4b. A green sits in a setting: low mounds behind and beside it and a hollow to one side (the
    // front, where the ball comes in, is left open). They die out at the putting surface itself.
    const gNorm = this.greenNormDist(x, z);
    if (this.landform && gNorm > 1.1 && gNorm < 4.6) {
      const gr = this.hole.greenRadius;
      const last = this.samples[this.samples.length - 1];
      const gx = x - this.hole.greenPos[0];
      const gz = z - this.hole.greenPos[1];
      const keep = smoothstep(1.12, 1.7, gNorm);
      const sd = this.seed * 3.7;
      // [how far round from straight behind (rad), how far out (green radii), height (m), radius (m)]
      const forms: [number, number, number, number][] = [
        [0.25 + 0.5 * Math.sin(sd), 2.05, 1.25 + 0.4 * Math.sin(sd * 1.3), gr * 1.05],
        [-1.25 + 0.3 * Math.cos(sd * 0.7), 1.9, 0.95 + 0.35 * Math.cos(sd), gr * 0.9],
        [1.45 + 0.3 * Math.sin(sd * 1.9), 1.95, Math.sin(sd * 2.3) > 0 ? -0.85 : 1.0, gr * 0.95],
      ];
      for (const [ang, out, height, radius] of forms) {
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        // (straight behind the green is the way the hole was played in)
        const dx = last.tx * c - last.tz * sn;
        const dz = last.tz * c + last.tx * sn;
        const d = Math.hypot(gx - dx * gr * out, gz - dz * gr * out);
        if (d < radius) {
          const k = 1 - smoothstep(0, radius, d);
          h += height * k * k * keep;
        }
      }
    }

    // 5. Sculpted Putting Green (subtle putting undulation + slightly raised apron)
    if (gNorm < 1.65) {
      // (the putting surface is the green's own shape to its edge; the land takes over across the fringe and the apron)
      const gBlend = 1 - smoothstep(1, 1.6, gNorm);
      const greenUndul =
        Math.sin((x - this.hole.greenPos[0]) * 0.24 + this.seed) * 0.16 +
        Math.cos((z - this.hole.greenPos[1]) * 0.22 - this.seed) * 0.14;
      const greenH = this.hole.greenElevation + 0.32 + greenUndul;
      h = lerp(h, greenH, gBlend);
    }

    return h;
  }

  /**
   * A tee has a view of its hole: the ground in front of it, out to where the fairway begins, does
   * not stand up in the line of sight (a hummock or raised tee lip a few paces ahead hid the landing
   * area). On downhill holes, slope the front bank cleanly downward toward the valley.
   */
  private openTeeView(x: number, z: number, h: number): number {
    const teeDx = x - this.hole.teePos[0];
    const teeDz = z - this.hole.teePos[1];
    if (Math.hypot(teeDx, teeDz) >= 120) return h;
    const ahead = teeDx * Math.sin(this.teeHeading) - teeDz * Math.cos(this.teeHeading);
    if (ahead <= 0) return h;
    const aside = Math.abs(teeDx * Math.cos(this.teeHeading) + teeDz * Math.sin(this.teeHeading));
    const dropSlope = Math.min(0, (this.hole.greenElevation - this.hole.teeElevation) / Math.max(90, this.hole.distanceM));
    const slopeTerm = dropSlope < -0.025 ? Math.max(-0.34, dropSlope * 2.4) : 0.03;
    const cap = this.hole.teeElevation - 0.35 + ahead * slopeTerm;
    if (h <= cap) return h;
    const startFade = this.teeRise > 0 ? smoothstep(9.5, 15.0, ahead) : smoothstep(2.2, 6.5, ahead);
    return lerp(h, cap, startFade * (1 - smoothstep(14 + ahead * 0.12, 30 + ahead * 0.2, aside)) * (1 - smoothstep(70, 120, ahead)));
  }

  /**
   * What a Block World hole cuts into and lays over its land. The columns are built from this too
   * (BlockEnv.sculpt): shaped only here, the ground the ball hit parted from the blocks in the picture.
   */
  private sculptBlock(x: number, z: number, land: number, cl: BlockClosest): number {
    let h = land;
    const halfFw = this.hole.fairwayWidth * 0.5;
    const dxT = x - this.hole.teePos[0];
    const dzT = z - this.hole.teePos[1];
    // Block Kingdom Hole 1: carve an open scenic river gorge on the right flank (Fwd 68..268m, Lat 24..64m)
    // so the sparkling turquoise river, arched stone bridge, village & waterfall plunge pool are never buried!
    // Block Valley Hole 1: carve an open scenic canyon river channel on the left flank (Fwd 48..295m, Lat -68..-18m)
    // so the sparkling turquoise canyon river & multi-channel waterfall plunge pool sit cleanly below the tee & fairway!
    if (this.hole.holeNumber === 1) {
      const gx = this.hole.greenPos[0] - this.hole.teePos[0];
      const gz = this.hole.greenPos[1] - this.hole.teePos[1];
      const glen = Math.hypot(gx, gz) || 1;
      const fwdX = gx / glen;
      const fwdZ = gz / glen;
      // Matches HqBlockKingdom.cpp Right2(-Fwd2.Y, Fwd2.X) exactly!
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const fwdM = dxT * fwdX + dzT * fwdZ;
      const latM = dxT * rightX + dzT * rightZ;
      if (this.theme === "block-valley" && fwdM > 42 && fwdM < 295 && latM < -14 && latM > -82) {
        const rCenter = -42 + Math.sin((fwdM - 55) / 28 * 0.65) * 9.0;
        const distR = Math.abs(latM - rCenter);
        const channelW = 1 - smoothstep(10, 26, distR);
        const endFade = smoothstep(42, 68, fwdM) * (1 - smoothstep(260, 295, fwdM));
        const cut = channelW * endFade;
        if (cut > 0.01) {
          const bedTarget = Math.min(this.waterLevel - 1.6, h - 4.5);
          h = lerp(h, bedTarget, cut * 0.92);
        }
      }
      if (this.theme === "block-kingdom" && fwdM > 50 && fwdM < 268 && latM > 10 && latM < 82) {
        const rCenter = 44 + Math.sin((fwdM - 68) / 21 * 0.55) * 8.0;
        const distR = Math.abs(latM - rCenter);
        const fwdEnv = smoothstep(50, 76, fwdM) * (1 - smoothstep(235, 268, fwdM));
        const latEnv = 1 - smoothstep(18, 36, distR);
        const gorgeMask = fwdEnv * latEnv;
        if (gorgeMask > 0) {
          const gorgeY = this.hole.greenElevation - 1.4 + Math.min(3.0, Math.max(0, distR - 12) * 0.20);
          h = lerp(h, Math.min(h, gorgeY), gorgeMask);
        }
      }
    }

    h = this.openTeeView(x, z, h);

    // Natural rolling fairway undulations & terraced voxel shoulders on Block Kingdom (zero impact on putting green/tee deck)
    const teeD = Math.hypot(dxT, dzT);
    if (this.theme === "block-kingdom" && this.greenNormDist(x, z) > 1.35 && teeD > 10) {
      const greenFade = smoothstep(1.35, 2.25, this.greenNormDist(x, z));
      const teeFade = smoothstep(10, 26, teeD);
      const fwRoll =
        2.35 * Math.sin(x * 0.034 + z * 0.027 + this.seed * 1.3) * Math.cos(x * 0.024 - z * 0.032) +
        1.15 * Math.sin(x * 0.070 - z * 0.060 + this.seed * 2.7);
      // Terraced voxel embankments rising beside the fairway corridor so the hole is carved INTO the valley
      const shoulderMask = smoothstep(halfFw * 0.92, halfFw + 16, cl.dist) * (1 - smoothstep(halfFw + 34, halfFw + 64, cl.dist));
      const rawShoulder = (2.8 + 2.6 * (0.5 + 0.5 * Math.sin(x * 0.048 + z * 0.042 + this.seed * 1.9))) * shoulderMask;
      const terracedShoulder = lerp(rawShoulder, Math.round(rawShoulder / 1.2) * 1.2, 0.55);
      h += (fwRoll + terracedShoulder) * greenFade * teeFade;
    }
    return h;
  }

  /**
   * Continuous surface fields for the Realistic renderer (signed distances instead of the
   * discrete classification of sampleSurface). Purely visual - gameplay never reads this.
   * `drawn`: the fairway's edge as an even distance, for the maps the ground is drawn from.
   */
  surfaceMetrics(x: number, z: number, out: GroundMetrics, drawn = false): GroundMetrics {
    const cl = this.closestOnCenterline(x, z);
    out.fairwaySd = drawn ? this.drawnFairwaySd(x, z, cl) : this.fairwaySd(x, z, cl);
    out.greenNorm = this.greenNormDist(x, z);
    // (9 is "nowhere near"; a hazard more than eleven of its radii away is at least that far off
    //  whichever way its outline wobbles, so it is not measured)
    let bMin = 9;
    for (const b of this.hole.bunkers) {
      if (beyond(x - b.x, z - b.z, 11 * Math.max(b.rx, b.rz))) continue;
      bMin = Math.min(bMin, this.bunkerNormDist(x, z, b));
    }
    out.bunkerNorm = bMin;
    let wMin = 9;
    for (const w of this.hole.waterHazards) {
      if (beyond(x - w.x, z - w.z, 11 * Math.max(w.rx, w.rz))) continue;
      wMin = Math.min(wMin, this.waterNormDist(x, z, w));
    }
    out.waterNorm = wMin;
    out.teeSd = this.teeSd(x, z);
    return out;
  }

  /** Analytical surface normal via central finite differences. */
  sampleNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const eps = 0.35;
    const hL = this.sampleHeight(x - eps, z);
    const hR = this.sampleHeight(x + eps, z);
    const hD = this.sampleHeight(x, z - eps);
    const hU = this.sampleHeight(x, z + eps);
    // The sea floor is not the slope of a floating island. At a cliff
    // use the available one-sided derivative of the playing surface.
    if (this.hole.skyIslands && Math.min(hL,hR,hD,hU) < 48) {
      const centre = this.sampleHeight(x,z);
      if (centre >= 48) {
        const slope = (a:number,b:number) => a<48 ? (b<48 ? 0 : 2*(centre-b))
          : b<48 ? 2*(a-centre) : a-b;
        return out.set(slope(hL,hR),2*eps,slope(hD,hU)).normalize();
      }
    }
    out.set(hL - hR, 2 * eps, hD - hU).normalize();
    return out;
  }
}

// ---------------------------------------------------------------------------
// Procedural PBR Textures (Grass Grain Bump + Water Ripples + Yardage Sign)
// ---------------------------------------------------------------------------

function createYardageSignTexture(hole: GolfHoleSpec, theme: CourseThemeId): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const bg = theme === "space-hop" ? "#0f172a" : theme === "candy-land" ? "#3b1d2e" : "#1f2e1f";
  const border = theme === "space-hop" ? "#38bdf8" : theme === "candy-land" ? "#f472b6" : "#d4af37";
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 232);

  ctx.fillStyle = border;
  ctx.font = "900 44px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`HÅL ${hole.holeNumber}  ·  PAR ${hole.par}`, 256, 82);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 38px system-ui, sans-serif";
  ctx.fillText(hole.nameSv.toUpperCase(), 256, 146);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "700 34px system-ui, sans-serif";
  ctx.fillText(`${hole.distanceM} m`, 256, 206);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFlagTexture(holeNumber: number, palette: CoursePalette): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const c = new THREE.Color(palette.flagColor);
  ctx.fillStyle = `#${c.getHexString()}`;
  ctx.fillRect(0, 0, 256, 160);

  if (palette.flagStripeColor !== undefined) {
    const s = new THREE.Color(palette.flagStripeColor);
    ctx.fillStyle = `#${s.getHexString()}`;
    ctx.fillRect(0, 58, 256, 44);
  }

  // Crisp circle badge with hole number
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(96, 80, 44, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#0f172a";
  ctx.font = "900 54px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(holeNumber), 96, 82);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// High-Resolution Terrain Mesh + Water + Tee Box + Green Cup & Flagstick
// ---------------------------------------------------------------------------

const realisticGroundByField = new WeakMap<CourseField, RealisticGroundData>();

/** Ground height / surface fields of the currently built Realistic terrain for this hole. */
export function getRealisticGroundData(field: CourseField): RealisticGroundData | null {
  return realisticGroundByField.get(field) ?? null;
}

export type BuiltCourseTerrain = {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh | null;
  flagPennant: THREE.Mesh;
  /** The pin's distance board: metres to the pin and its height over the ball. */
  updateBeacon(distanceM: number, elevDeltaM: number): void;
  /** The course HUD draws the flag marker in screen space instead of this sprite. */
  useScreenBeacon(): void;
  update(t: number, windDirRad?: number, windSpeedMs?: number): void;
  dispose(): void;
};

function createVoxelGroundAlbedoTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // 4x4 tiled 16px pixel-art block grid (multiplied by vertex colors)
  const blockPx = 16;
  const px = 4;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let by = 0; by < size / blockPx; by++) {
    for (let bx = 0; bx < size / blockPx; bx++) {
      const tileTone = ((bx + by) % 2 === 0) ? 248 : 232;
      for (let py = 0; py < blockPx; py += px) {
        for (let px0 = 0; px0 < blockPx; px0 += px) {
          const edge = px0 === 0 || py === 0;
          const jitter = Math.round((rand() - 0.5) * 28);
          const v = Math.max(185, Math.min(255, tileTone + jitter - (edge ? 16 : 0)));
          ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
          ctx.fillRect(bx * blockPx + px0, by * blockPx + py, px, px);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVoxelWaterAlbedoTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const px = 4;
  for (let y = 0; y < size; y += px) {
    for (let x = 0; x < size; x += px) {
      const wave = ((x / px + y / px) % 4 === 0) ? 1 : ((x / px + 2 * (y / px)) % 5 === 0 ? -1 : 0);
      const r = wave > 0 ? 96 : wave < 0 ? 34 : 52;
      const g = wave > 0 ? 196 : wave < 0 ? 124 : 158;
      const b = wave > 0 ? 255 : wave < 0 ? 226 : 244;
      ctx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
      ctx.fillRect(x, y, px, px);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCourseTerrain(field: CourseField, gimmeDistanceM = 0, visualStyle: VisualStyle = "cartoon"): BuiltCourseTerrain {
  const { hole, theme, bounds } = field;
  const isRealistic = visualStyle === "realistic";
  const isBlock = visualStyle === "block";
  const palette = getEffectivePalette(theme, visualStyle);
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];

  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  // High-resolution sculpted terrain mesh (140 x 180 = 25,200 quads)
  const segX = isRealistic ? 312 : 156;
  const segZ = isRealistic ? 400 : 200;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  // for the pixel shader of the drawn looks: how far outside the fairway each vertex is, and whether it is plain turf
  const fwEdge = isRealistic ? null : new Float32Array(pos.count);
  const turfMask = isRealistic ? null : new Float32Array(pos.count);
  /** For the drawn looks: how far outside the putting green each vertex is (m), and whether a green could be drawn there (not sand, not water). */
  const grEdge = isRealistic ? null : new Float32Array(pos.count * 2);

  const cosH = Math.cos(field.teeHeading);
  const sinH = Math.sin(field.teeHeading);
  // Block World: where the ground is drawn as columns of blocks the smooth mesh steps aside
  const underBlocks = field.block ? new Uint8Array(pos.count) : null;

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + centerX;
    const wz = pos.getZ(i) + centerZ;
    const wy = field.sampleHeight(wx, wz);
    if (field.block && underBlocks) {
      const hy = field.block.hiddenMeshHeight(wx, wz, wy);
      pos.setY(i, hy);
      if (hy !== wy) underBlocks[i] = 1;
    } else {
      pos.setY(i, wy);
    }
    if (isRealistic) continue; // photo-PBR splat shader colours the Realistic terrain per pixel

    const cl = field.closestOnCenterline(wx, wz);

    // Mowed stripe coordinate rotated along fairway heading
    const stripeCoord = wx * cosH - wz * sinH;
    const crossCoord = wx * sinH + wz * cosH;

    // 1. Base rough & hillside color (rich sunlit/shaded variation)
    const roughVar = clamp01(0.5 + 0.5 * fbm2(wx * 0.45, wz * 0.45, 7.7));
    const slopeShade = clamp01(0.82 + (wy - hole.greenElevation) * 0.014);
    let r = lerp(palette.roughDark[0], palette.roughLight[0], roughVar) * slopeShade;
    let g = lerp(palette.roughDark[1], palette.roughLight[1], roughVar) * slopeShade;
    let b = lerp(palette.roughDark[2], palette.roughLight[2], roughVar) * slopeShade;

    // Cliff rock tint on high ridges
    const cliffBlend = smoothstep(
      Math.max(hole.teeElevation, hole.greenElevation) + 9.5,
      Math.max(hole.teeElevation, hole.greenElevation) + 16.5,
      wy,
    );
    if (!isRealistic && cliffBlend > 0.001) {
      const rockVar = 0.86 + 0.22 * fbm2(wx * 1.2, wz * 1.2, 17.3);
      r = lerp(r, palette.cliff[0] * rockVar, cliffBlend);
      g = lerp(g, palette.cliff[1] * rockVar, cliffBlend);
      b = lerp(b, palette.cliff[2] * rockVar, cliffBlend);
    }

    let notTurf = cliffBlend;
    // Natural wet rocky/pebble shoreline bank near water level
    if ((hole.coastal || hole.waterHazards.length > 0 || field.layout.terrain === "coastal-left" || field.layout.terrain === "coastal-right" || field.layout.terrain === "island-atoll")) {
      const shoreTop = isRealistic ? field.waterLevel + 1.35 : field.waterLevel + 1.05;
      const shoreBlend = 1 - smoothstep(field.waterLevel - 0.15, shoreTop, wy);
      if (shoreBlend > 0.001) {
        notTurf = Math.max(notTurf, shoreBlend);
        const depthDark = clamp01((field.waterLevel + 0.22 - wy) / 1.4);
        const pebbleVar = 0.86 + fbm2(wx * 2.3, wz * 2.3, 14.3) * 0.28;
        const sr = lerp(palette.shore[0] * pebbleVar, palette.shore[0] * 0.34, depthDark);
        const sg = lerp(palette.shore[1] * pebbleVar, palette.shore[1] * 0.38, depthDark);
        const sb = lerp(palette.shore[2] * pebbleVar, palette.shore[2] * 0.42, depthDark);
        r = lerp(r, sr, shoreBlend);
        g = lerp(g, sg, shoreBlend);
        b = lerp(b, sb, shoreBlend);
      }
    }

    // 2. Smooth anti-aliased Fairway mowed stripes or crisp suburban/voxel checkerboard!
    const fwSd = field.fairwaySd(wx, wz, cl) - (isRealistic ? fbm2(wx * 0.28, wz * 0.28, 7.3) * 1.15 : 0);
    // (the first cut, and the fairway's own edge, are drawn per pixel: cartoonTurf.ts)
    if (fwEdge) fwEdge[i] = Math.max(-16, Math.min(26, fwSd));
    const fwBlend = 1 - smoothstep(-1.25, 1.25, fwSd);
    if (fwBlend > 0.001) {
      let stripe: number;
      if (palette.fairwayPattern === "checker") {
        const cell = isBlock || theme === "block-valley" ? 3.8 : 5.2;
        const cx = Math.sin((crossCoord / cell) * Math.PI);
        const cz = Math.sin((stripeCoord / cell) * Math.PI);
        stripe = smoothstep(-0.18, 0.18, cx * cz);
      } else {
        stripe = smoothstep(-0.15, 0.15, Math.sin((crossCoord / 4.4) * Math.PI));
      }
      const micro = fbm2(wx * 0.9, wz * 0.9, 4.2) * 0.022;
      const fr = lerp(palette.fairwayDark[0], palette.fairwayLight[0], stripe) + micro;
      const fg = lerp(palette.fairwayDark[1], palette.fairwayLight[1], stripe) + micro;
      const fb = lerp(palette.fairwayDark[2], palette.fairwayLight[2], stripe) + micro;
      r = lerp(r, fr, fwBlend);
      g = lerp(g, fg, fwBlend);
      b = lerp(b, fb, fwBlend);
    }

    // 3. Smooth Fringe & Velvet Putting Green
    const gNorm = field.greenNormDist(wx, wz);
    if (grEdge) grEdge[i * 2] = Math.max(-14, Math.min(14, (gNorm - 1) * hole.greenRadius));
    if (gNorm < 1.35) {
      const fringeBlend = 1 - smoothstep(1.0 + 1.6 / hole.greenRadius, 1.0 + 3.0 / hole.greenRadius, gNorm);
      r = lerp(r, palette.fringe[0], fringeBlend);
      g = lerp(g, palette.fringe[1], fringeBlend);
      b = lerp(b, palette.fringe[2], fringeBlend);

      const greenBlend = 1 - smoothstep(0.94, 1.04, gNorm);
      if (greenBlend > 0.001) {
        const gStripe = smoothstep(-0.25, 0.25, Math.sin((stripeCoord / 1.9) * Math.PI));
        const gr = lerp(palette.greenDark[0], palette.greenLight[0], gStripe);
        const gg = lerp(palette.greenDark[1], palette.greenLight[1], gStripe);
        const gb = lerp(palette.greenDark[2], palette.greenLight[2], gStripe);
        r = lerp(r, gr, greenBlend);
        g = lerp(g, gg, greenBlend);
        b = lerp(b, gb, greenBlend);
      }
    }

    // 4. Sculpted Tee Box pad
    if (field.isOnTeeBox(wx, wz)) {
      const tStripe = smoothstep(-0.2, 0.2, Math.sin((crossCoord / 1.6) * Math.PI));
      r = lerp(palette.teeDark[0], palette.teeLight[0], tStripe);
      g = lerp(palette.teeDark[1], palette.teeLight[1], tStripe);
      b = lerp(palette.teeDark[2], palette.teeLight[2], tStripe);
    }

    // 5. Recessed Sand Bunkers (smooth sandy transition)
    const surf = field.sampleSurface(wx, wz);
    if (turfMask) turfMask[i] = (surf === "fairway" || surf === "semi" || surf === "rough") && notTurf < 0.25 ? 1 : 0;
    if (grEdge) grEdge[i * 2 + 1] = surf === "bunker" || surf === "water" ? 0 : 1;
    if (surf === "bunker") {
      const shade = clamp01(0.55 + fbm2(wx * 1.4, wz * 1.4, 9.1) * 0.25 + (wy - hole.greenElevation) * 0.14);
      r = lerp(palette.bunkerDark[0], palette.bunkerLight[0], shade);
      g = lerp(palette.bunkerDark[1], palette.bunkerLight[1], shade);
      b = lerp(palette.bunkerDark[2], palette.bunkerLight[2], shade);
    }

    // Convert rich sRGB palette values into true Three.js linear vertex colors!
    colors[i * 3] = srgb(r);
    colors[i * 3 + 1] = srgb(g);
    colors[i * 3 + 2] = srgb(b);
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  if (fwEdge && turfMask) {
    geo.setAttribute("fwEdge", new THREE.BufferAttribute(fwEdge, 1));
    geo.setAttribute("turfMask", new THREE.BufferAttribute(turfMask, 1));
    if (grEdge) geo.setAttribute("grEdge", new THREE.BufferAttribute(grEdge, 2));
  }
  if (underBlocks && geo.index) {
    // drop the triangles that lie wholly under the columns: they would only be drawn to be hidden
    const src = geo.index.array;
    const kept: number[] = [];
    for (let i = 0; i < src.length; i += 3) {
      if (underBlocks[src[i]] && underBlocks[src[i + 1]] && underBlocks[src[i + 2]]) continue;
      kept.push(src[i], src[i + 1], src[i + 2]);
    }
    geo.setIndex(kept);
  }
  if (hole.skyIslands) {
    const islands = buildSkyCliffs(geo, centerX, centerZ, visualStyle, hole.holeNumber);
    group.add(islands.group);
    disposables.push(islands);
  }
  geo.computeVertexNormals();
  disposables.push(geo);

  const baseGrassAlbedo = isBlock ? null : getPhotorealGrassAlbedoTexture();
  const baseGrassBump = isBlock ? null : getPhotorealGrassBumpTexture();
  const baseGrassNormal = isRealistic ? getPhotorealGrassNormalTexture() : null;
  const tileX = Math.max(12, Math.round(width / (isBlock ? 4.0 : isRealistic ? 5.2 : 6.2)));
  const tileZ = Math.max(16, Math.round(depth / (isBlock ? 4.0 : isRealistic ? 5.2 : 6.2)));
  let grassAlbedo: THREE.CanvasTexture | null = null;
  let grassBump: THREE.CanvasTexture | null = null;
  let grassNormal: THREE.CanvasTexture | null = null;
  if (isBlock) {
    grassAlbedo = createVoxelGroundAlbedoTexture();
    if (grassAlbedo) {
      grassAlbedo.repeat.set(tileX, tileZ);
      disposables.push(grassAlbedo);
    }
  } else if (baseGrassAlbedo) {
    grassAlbedo = baseGrassAlbedo.clone();
    grassAlbedo.needsUpdate = true;
    grassAlbedo.repeat.set(tileX, tileZ);
    disposables.push(grassAlbedo);
  }
  if (baseGrassNormal) {
    grassNormal = baseGrassNormal.clone();
    grassNormal.needsUpdate = true;
    grassNormal.repeat.set(tileX * 1.4, tileZ * 1.4);
    disposables.push(grassNormal);
  } else if (baseGrassBump) {
    grassBump = baseGrassBump.clone();
    grassBump.needsUpdate = true;
    grassBump.repeat.set(tileX, tileZ);
    disposables.push(grassBump);
  }
  let realisticGround: RealisticGroundData | null = null;
  if (isRealistic) {
    const heights = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) heights[i] = pos.getY(i);
    realisticGround = buildGroundData({
      minX: bounds.minX,
      maxX: bounds.maxX,
      minZ: bounds.minZ,
      maxZ: bounds.maxZ,
      heights,
      gridW: segX + 1,
      gridH: segZ + 1,
      metrics: (x, z, out) => field.surfaceMetrics(x, z, out, true),
      smallestHazard: [...hole.bunkers, ...hole.waterHazards].reduce((r, h) => Math.min(r, h.rx, h.rz), 40),
      waterLevel: field.waterLevel,
      hasWater: (hole.coastal || hole.waterHazards.length > 0 || field.layout.terrain === "coastal-left" || field.layout.terrain === "coastal-right" || field.layout.terrain === "island-atoll"),
      fringeNorm: 2.3 / hole.greenRadius,
      stripeHeading: field.teeHeading,
      heightBase: hole.teeElevation,
      autumn: getSeason(theme === "autumn-ridge" ? "autumn" : "summer") === "autumn",
    });
    realisticGroundByField.set(field, realisticGround);
    disposables.push(realisticGround);
  }
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: grassAlbedo ?? undefined,
    roughness: isRealistic ? 0.91 : 0.88,
    metalness: 0.01,
    normalMap: grassNormal ?? undefined,
    normalScale: grassNormal ? new THREE.Vector2(0.52, 0.52) : undefined,
    bumpMap: grassBump ?? undefined,
    bumpScale: 0.14,
    envMapIntensity: isRealistic ? 0.82 : 1.0,
  });
  if (isRealistic) {
    enhanceRealisticTerrainMaterial(terrainMat, {
      teeHeading: field.teeHeading,
      waterLevel: field.waterLevel,
      hasWater: (hole.coastal || hole.waterHazards.length > 0 || field.layout.terrain === "coastal-left" || field.layout.terrain === "coastal-right" || field.layout.terrain === "island-atoll"),
      stripeWidth: 4.5,
      stripeStrength: 0.068,
    });
  }
  // the drawn look gets the paddock's living turf: mottled, grained, per pixel
  // ... and both drawn looks get the fairway and its first cut cut along a clean line
  if (!isRealistic) {
    const lin = (c: readonly number[], k = 1): [number, number, number] => [srgb(c[0] * k), srgb(c[1] * k), srgb(c[2] * k)];
    const semi = [0, 1, 2].map((k) => (palette.roughDark[k] + palette.roughLight[k]) * 0.5 * 0.42 + (palette.fairwayDark[k] + palette.fairwayLight[k]) * 0.29);
    applyCartoonTurf(terrainMat, {
      fairwayDark: lin(palette.fairwayDark),
      fairwayLight: lin(palette.fairwayLight),
      semi: lin(semi),
      greenDark: lin(palette.greenDark),
      greenLight: lin(palette.greenLight),
      fringe: lin(palette.fringe),
      heading: [sinH, cosH],
      // (a Block World's squares are two blocks a side, on the grid of its blocks)
      checker: palette.fairwayPattern === "checker" ? (field.block ? BLOCK_CELL * 2 : isBlock || theme === "block-valley" ? 3.8 : 5.2) : 0,
      mottle: !isBlock,
      block: field.block ? BLOCK_CELL : 0,
    });
  }
  disposables.push(terrainMat);
  const realisticBiome = isRealistic ? getRealisticBiomeProfile(theme) : undefined;
  const sculptedLips = realisticGround !== null && hole.bunkers.length > 0;
  const realisticTerrain = realisticGround ? createRealisticTerrainMaterial(realisticGround, realisticBiome, { sculptedLips }) : null;
  if (realisticTerrain) disposables.push(realisticTerrain);

  const terrainMesh = new THREE.Mesh(geo, realisticTerrain ? realisticTerrain.material : terrainMat);
  terrainMesh.position.set(centerX, 0, centerZ);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // open sea on the coastal holes (swell and surf), a gently lapping edge on burns, ponds and lakes
  const openSea = Boolean(hole.coastal) || field.layout.terrain === "coastal-left" || field.layout.terrain === "coastal-right" || field.layout.terrain === "island-atoll";
  if (!hole.skyIslands && realisticGround && realisticTerrain) {
    // Realistic only: the ground carries on past the edge of the playable height field (visual, no collider)
    const apron = buildRealisticTerrainApron(
      { minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.minZ, maxZ: bounds.maxZ, heightAt: realisticGround.heightAt, waterLevel: realisticGround.waterLevel, hasWater: realisticGround.hasWater, openSea },
      realisticTerrain.material,
    );
    group.add(apron.mesh);
    disposables.push(apron);
    // (the woods carry on past the edge too: courseForest plants the apron)
    realisticGround.outerLand = (n, rnd) => apron.scatter(n, rnd);
  }

  if (realisticGround && sculptedLips) {
    // Realistic only: a sod lip standing proud of the sand around every bunker (visual, no physics)
    const lipMaterial = createRealisticTerrainMaterial(realisticGround, realisticBiome, { sculptedLips, lip: true });
    const lips = buildRealisticBunkerLips(hole.bunkers, realisticGround, lipMaterial.material);
    group.add(lips.mesh);
    disposables.push(lipMaterial, lips);
  }
  if (realisticGround && (!realisticBiome || ["parkland", "links", "coastal-cypress", "tropical-palms"].includes(realisticBiome.foliage.mode))) {
    // Realistic only: hole sign, bench and ball washer beside the tee (visual, no colliders). On every course that
    // is a golf course on Earth; not among the candy trees or on the moon.
    const teeDetails = buildRealisticTeeDetails(realisticGround, { teePos: hole.teePos, heading: field.teeHeading, holeNumber: hole.holeNumber, par: hole.par });
    group.add(teeDetails.group);
    disposables.push(teeDetails);
    // ... and what the greenkeeper leaves out on the hole: stakes round the water, a rake by each bunker, distance posts
    const furniture = buildRealisticCourseFurniture(realisticGround, { bunkers: hole.bunkers, water: hole.waterHazards, centreline: field.samples, seed: hole.holeNumber * 31 + 7 });
    group.add(furniture.group);
    disposables.push(furniture);
    // ... and reed standing in the shallows along parts of a pond's bank
    const reeds = buildRealisticReeds(realisticGround, { water: hole.waterHazards, seed: hole.holeNumber * 17 + 3 });
    if (reeds) {
      group.add(reeds.group);
      disposables.push(reeds);
    }
    // ... and in autumn, among broadleaf trees, a leaf coming down now and then
    if (realisticGround.autumn > 0.5 && (!realisticBiome || realisticBiome.foliage.mode === "parkland")) {
      const leaves = buildRealisticFallingLeaves(realisticGround);
      if (leaves) {
        group.add(leaves.group);
        disposables.push(leaves);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Animated Water Plane (when hole has water hazards or coastal sea)
  // -------------------------------------------------------------------------
  let waterMesh: THREE.Mesh | null = null;
  let waterTex: THREE.CanvasTexture | null = null;
  let waterTimeUniform: { value: number } | null = null;
  let realisticWater: RealisticWaterHandle | null = null;
  if ((hole.coastal || hole.waterHazards.length > 0 || field.layout.terrain === "coastal-left" || field.layout.terrain === "coastal-right" || field.layout.terrain === "island-atoll")) {
    // (the open sea runs on past the land; a pond's water lies under the land only: beyond the edge
    // of a drawn-look hole there is no ground to hide it, and it showed as a pale band round the hole)
    const openWater = Boolean(hole.coastal) || field.layout.terrain === "coastal-left" || field.layout.terrain === "coastal-right" || field.layout.terrain === "island-atoll";
    const over = openWater || isRealistic ? 180 : -1.5;
    const waterGeo = new THREE.PlaneGeometry(width + over, depth + over, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    disposables.push(waterGeo);

    const baseWater = getWaterRippleBumpTexture();
    if (baseWater) {
      waterTex = baseWater.clone();
      waterTex.needsUpdate = true;
      waterTex.repeat.set(Math.max(10, Math.round(width / 15)), Math.max(12, Math.round(depth / 15)));
      disposables.push(waterTex);
    }
    if (isRealistic && realisticGround) {
      // the open sea runs on to the horizon; a lake only needs to cover its own basin
      const reach = openSea ? 1700 : 140;
      realisticWater = buildRealisticWater(realisticGround, width + reach, depth + reach, centerX, centerZ, realisticBiome?.water.bodyColor, openSea ? 1 : 0.12);
      group.add(realisticWater.mesh);
      disposables.push(realisticWater);
      waterMesh = realisticWater.mesh;
    } else if (isRealistic && typeof window !== "undefined") {
      // High-grade real-time reflective ripple lake: planar Reflector + animated dual-layer
      // wave UV distortion + physical Schlick Fresnel + deep forest-navy water + sun glints!
      const reflGeo = new THREE.PlaneGeometry(width + 140, depth + 140);
      const reflector = new Reflector(reflGeo, {
        clipBias: 0.004,
        textureWidth: 1024,
        textureHeight: 1024,
        color: 0xffffff,
      });
      const reflMat = reflector.material as THREE.ShaderMaterial;
      waterTimeUniform = { value: 0 };
      reflMat.uniforms.uTime = waterTimeUniform;
      reflMat.uniforms.uSunDir = { value: new THREE.Vector3(0.62, 0.44, 0.42).normalize() };
      reflMat.uniforms.uSunColor = { value: new THREE.Color(0xfff4de) };
      reflMat.uniforms.uDeepColor = { value: new THREE.Color(0x0d1e2a) };
      reflMat.uniforms.uShallowColor = { value: new THREE.Color(0x162e35) };
      reflMat.uniforms.uFogColor = { value: new THREE.Color(palette.fogColor) };
      reflMat.uniforms.uFogNear = { value: palette.fogNear };
      reflMat.uniforms.uFogFar = { value: palette.fogFar };
      reflMat.vertexShader = [
        'uniform mat4 textureMatrix;',
        'varying vec4 vUv;',
        'varying vec3 vWorldPos;',
        'varying float vFogDepth;',
        'void main() {',
        '  vUv = textureMatrix * vec4(position, 1.0);',
        '  vec4 worldPos = modelMatrix * vec4(position, 1.0);',
        '  vWorldPos = worldPos.xyz;',
        '  vec4 mvPos = viewMatrix * worldPos;',
        '  vFogDepth = -mvPos.z;',
        '  gl_Position = projectionMatrix * mvPos;',
        '}',
      ].join('\n');
      reflMat.fragmentShader = [
        'uniform sampler2D tDiffuse;',
        'uniform float uTime;',
        'uniform vec3 uSunDir;',
        'uniform vec3 uSunColor;',
        'uniform vec3 uDeepColor;',
        'uniform vec3 uShallowColor;',
        'uniform vec3 uFogColor;',
        'uniform float uFogNear;',
        'uniform float uFogFar;',
        'varying vec4 vUv;',
        'varying vec3 vWorldPos;',
        'varying float vFogDepth;',
        'void main() {',
        '  vec2 p = vWorldPos.xz;',
        '  float t = uTime;',
        '  // Dual-layer animated wave octaves + fine capillary shimmer',
        '  float w1 = sin(p.x * 0.52 + p.y * 0.34 + t * 1.15);',
        '  float w2 = cos(p.x * 0.31 - p.y * 0.68 + t * 0.92);',
        '  float w3 = sin(p.x * 1.38 + p.y * 1.12 - t * 1.65) * 0.48;',
        '  float w4 = cos(p.x * 1.95 - p.y * 1.62 + t * 1.38) * 0.32;',
        '  float dx = (w1 * 0.52 - w2 * 0.31 + w3 * 1.38 - w4 * 1.95) * 0.015;',
        '  float dz = (w1 * 0.34 + w2 * 0.68 + w3 * 1.12 + w4 * 1.62) * 0.015;',
        '  vec3 N = normalize(vec3(dx, 1.0, dz));',
        '  vec3 V = normalize(cameraPosition - vWorldPos);',
        '  // Perturb planar reflection UVs gently so reflected autumn trees & blue sky shimmer cleanly',
        '  vec2 uv = vUv.xy / max(0.0001, vUv.w);',
        '  uv += N.xz * 0.095;',
        '  uv = clamp(uv, vec2(0.004), vec2(0.996));',
        '  vec3 refl = texture2D(tDiffuse, uv).rgb;',
        '  // Physical Schlick Fresnel: steep = deep forest-navy, grazing = crisp mirror reflection',
        '  float ndotv = clamp(dot(N, V), 0.0, 1.0);',
        '  float fresnel = 0.05 + 0.95 * pow(1.0 - ndotv, 3.2);',
        '  float reflWeight = clamp(0.32 + fresnel * 0.62, 0.32, 0.92);',
        '  vec3 waterBody = mix(uDeepColor, uShallowColor, 0.35 + 0.22 * w2);',
        '  vec3 col = mix(waterBody, refl * 1.08, reflWeight);',
        '  // Subtle natural sun specular shimmer on wave crests (no harsh white bands)',
        '  vec3 H = normalize(uSunDir + V);',
        '  float spec = pow(max(dot(N, H), 0.0), 260.0) * 0.55;',
        '  float specBroad = pow(max(dot(N, H), 0.0), 40.0) * 0.05;',
        '  col += uSunColor * (spec + specBroad);',
        '  // Match scene linear aerial-perspective fog',
        '  float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);',
        '  col = mix(col, uFogColor, fogFactor);',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}',
      ].join('\n');
      reflMat.needsUpdate = true;
      reflector.rotation.x = -Math.PI / 2;
      reflector.position.set(centerX, field.waterLevel, centerZ);
      group.add(reflector);
      disposables.push(reflGeo, reflector);
      waterMesh = reflector;
    } else if (isBlock) {
      // Crisp pixelated tiled block water
      const voxelWaterTex = createVoxelWaterAlbedoTexture();
      if (voxelWaterTex) {
        voxelWaterTex.repeat.set(Math.max(14, Math.round(width / 5.5)), Math.max(16, Math.round(depth / 5.5)));
        disposables.push(voxelWaterTex);
      }
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: voxelWaterTex ?? undefined,
        emissive: palette.waterEmissive,
        emissiveIntensity: 0.22,
        roughness: 0.18,
        metalness: 0.12,
        transparent: true,
        opacity: 0.88,
      });
      disposables.push(waterMat);
      waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.set(centerX, field.waterLevel, centerZ);
      waterMesh.receiveShadow = true;
      group.add(waterMesh);
    } else {
      // Stylized / cartoon animated pond water
      const waterMat = new THREE.MeshStandardMaterial({
        color: theme === "magic-golf" || theme === "dino-safari" ? 0x1b463d : palette.waterColor,
        emissive: palette.waterEmissive,
        emissiveIntensity: palette.waterEmissiveIntensity * 0.7,
        roughness: Math.min(0.11, palette.waterRoughness),
        metalness: theme === "candy-land" ? 0.24 : 0.42,
        transparent: palette.waterOpacity < 0.99,
        opacity: Math.max(0.88, palette.waterOpacity),
        bumpMap: waterTex ?? undefined,
        bumpScale: 0.16,
      });
      disposables.push(waterMat);

      waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.set(centerX, field.waterLevel, centerZ);
      waterMesh.receiveShadow = true;
      group.add(waterMesh);
    }
  }

  // -------------------------------------------------------------------------
  // Tee Box Furniture: Twin Tee Markers + Sculpted Yardage Plaque
  // -------------------------------------------------------------------------
  const teeY = field.sampleHeight(hole.teePos[0], hole.teePos[1]);
  const teeGroup = new THREE.Group();
  teeGroup.position.set(hole.teePos[0], teeY, hole.teePos[1]);
  teeGroup.rotation.y = -field.teeHeading;
  group.add(teeGroup);

  if (isRealistic) {
    // Organic grass-mounded tee box with subtle dark bronze/wood tee pegs (NO timber sandbox or wooden sign!)
    const pegGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.30, 12);
    const capGeo = new THREE.SphereGeometry(0.062, 12, 10);
    const pegMat = new THREE.MeshStandardMaterial({
      color: 0x3b2f24,
      roughness: 0.62,
      metalness: 0.22,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x7c6548,
      roughness: 0.38,
      metalness: 0.45,
    });
    disposables.push(pegGeo, capGeo, pegMat, capMat);

    for (const side of [-2.25, 2.25]) {
      const peg = new THREE.Mesh(pegGeo, pegMat);
      peg.position.set(side, 0.14, 0.12);
      peg.castShadow = true;
      teeGroup.add(peg);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(side, 0.29, 0.12);
      teeGroup.add(cap);
    }

  } else {
    // crisp matte-white spherical tee markers on short tapered tees
    const markerGeo = new THREE.SphereGeometry(0.17, 18, 14);
    const markerStemGeo = new THREE.CylinderGeometry(0.032, 0.048, 0.14, 10);
    const markerBaseGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.035, 12);
    const markerMat = new THREE.MeshStandardMaterial({
      color: theme === "space-hop" ? 0x38bdf8 : 0xf4f6f8,
      roughness: 0.36,
      metalness: theme === "space-hop" ? 0.55 : 0.08,
    });
    disposables.push(markerGeo, markerStemGeo, markerBaseGeo, markerMat);
  
    for (const side of [-2.25, 2.25]) {
      const m = new THREE.Mesh(markerGeo, markerMat);
      m.position.set(side, 0.20, 0.12);
      m.castShadow = true;
      teeGroup.add(m);
      const stem = new THREE.Mesh(markerStemGeo, markerMat);
      stem.position.set(side, 0.07, 0.12);
      teeGroup.add(stem);
      const base = new THREE.Mesh(markerBaseGeo, markerMat);
      base.position.set(side, 0.015, 0.12);
      teeGroup.add(base);
    }
  
    // weathered horizontal railroad-tie timber retaining wall along tee box front!
    if (theme !== "space-hop") {
      const baseTieTex = getRailroadTieTimberTexture();
      let tieTex: THREE.CanvasTexture | null = null;
      if (baseTieTex) {
        tieTex = baseTieTex.clone();
        tieTex.needsUpdate = true;
        tieTex.repeat.set(3.2, 1);
        disposables.push(tieTex);
      }
      const timberMat = new THREE.MeshStandardMaterial({
        color: theme === "candy-land" ? 0xd4b296 : 0xffffff,
        map: tieTex ?? undefined,
        roughness: 0.90,
        metalness: 0.02,
      });
      const frontBeamGeo = new THREE.BoxGeometry(9.6, 0.32, 0.34);
      const lowerBeamGeo = new THREE.BoxGeometry(8.8, 0.52, 0.32);
      const sideCurbGeo = new THREE.BoxGeometry(0.28, 0.24, 6.2);
      disposables.push(timberMat, frontBeamGeo, lowerBeamGeo, sideCurbGeo);
  
      // Primary tee retaining timber beam right in front of the tee mat
      const frontBeam = new THREE.Mesh(frontBeamGeo, timberMat);
      frontBeam.position.set(0, 0.04, -3.55);
      frontBeam.castShadow = true;
      frontBeam.receiveShadow = true;
      teeGroup.add(frontBeam);
  
      // Subtle weathered side curb timbers framing the tee box
      for (const sx of [-4.65, 4.65]) {
        const curb = new THREE.Mesh(sideCurbGeo, timberMat);
        curb.position.set(sx, 0.02, -0.55);
        curb.castShadow = true;
        curb.receiveShadow = true;
        teeGroup.add(curb);
      }
  
      // Forward junior/green tee markers & second stepped timber wall 6.8m ahead
      const fwdDist = 6.8;
      const fwdWorldX = hole.teePos[0] + Math.sin(field.teeHeading) * fwdDist;
      const fwdWorldZ = hole.teePos[1] - Math.cos(field.teeHeading) * fwdDist;
      const fwdGroundY = field.sampleHeight(fwdWorldX, fwdWorldZ);
      const beamDist = fwdDist + 2.6;
      const beamWorldX = hole.teePos[0] + Math.sin(field.teeHeading) * beamDist;
      const beamWorldZ = hole.teePos[1] - Math.cos(field.teeHeading) * beamDist;
      const beamGroundY = field.sampleHeight(beamWorldX, beamWorldZ);
      if (fwdGroundY > field.waterLevel + 0.45 && beamGroundY > field.waterLevel + 0.35) {
        const fwdRelY = fwdGroundY - teeY;
        const beamRelY = beamGroundY - teeY;
        const lowerBeam = new THREE.Mesh(lowerBeamGeo, timberMat);
        // Embedded firmly into the actual terrain height at beamDist (zero floating gap!)
        lowerBeam.position.set(0, beamRelY - 0.08, -beamDist);
        lowerBeam.castShadow = true;
        lowerBeam.receiveShadow = true;
        teeGroup.add(lowerBeam);
  
        const fwdMarkerMat = new THREE.MeshStandardMaterial({
          color: 0x166534,
          roughness: 0.34,
          metalness: 0.12,
        });
        disposables.push(fwdMarkerMat);
        for (const side of [-1.75, 1.75]) {
          const fm = new THREE.Mesh(markerGeo, fwdMarkerMat);
          fm.position.set(side, fwdRelY + 0.14, -fwdDist);
          fm.scale.setScalar(0.76);
          fm.castShadow = true;
          teeGroup.add(fm);
        }
      }
    }
  
    // Yardage sign beside tee box (left side)
    const postMat = new THREE.MeshStandardMaterial({
      color: theme === "space-hop" ? 0x334155 : 0x5c3a21,
      roughness: 0.72,
      metalness: theme === "space-hop" ? 0.6 : 0.08,
    });
    const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.35, 10);
    const signGeo = new THREE.BoxGeometry(1.55, 0.82, 0.1);
    const signTex = createYardageSignTexture(hole, theme);
    const signFaceMat = new THREE.MeshStandardMaterial({
      map: signTex ?? undefined,
      color: 0xffffff,
      roughness: 0.45,
    });
    disposables.push(postMat, postGeo, signGeo, signFaceMat);
    if (signTex) disposables.push(signTex);
  
    const signHolder = new THREE.Group();
    signHolder.position.set(-4.1, 0, -1.8);
    signHolder.rotation.y = 0.38;
    const postL = new THREE.Mesh(postGeo, postMat);
    postL.position.set(-0.52, 0.62, -0.11);
    postL.castShadow = true;
    const postR = new THREE.Mesh(postGeo, postMat);
    postR.position.set(0.52, 0.62, -0.11);
    postR.castShadow = true;
    const plaque = new THREE.Mesh(signGeo, [postMat, postMat, postMat, postMat, signFaceMat, postMat]);
    plaque.position.set(0, 1.05, 0);
    plaque.castShadow = true;
    signHolder.add(postL, postR, plaque);
    teeGroup.add(signHolder);
  }

  // -------------------------------------------------------------------------
  // Putting Green Furniture: Recessed Cup + White Liner + Waving Flagstick
  // -------------------------------------------------------------------------
  const [pinX, pinZ] = field.pinPos;
  const pinY = field.sampleHeight(pinX, pinZ);
  const pinGroup = new THREE.Group();
  pinGroup.position.set(pinX, pinY, pinZ);
  group.add(pinGroup);

  // White cup liner ring + dark recessed interior
  const linerGeo = new THREE.RingGeometry(0.16, 0.24, 28);
  linerGeo.rotateX(-Math.PI / 2);
  const linerMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
  const holeGeo = new THREE.CircleGeometry(0.16, 24);
  holeGeo.rotateX(-Math.PI / 2);
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x05080d });
  const liner = new THREE.Mesh(linerGeo, linerMat);
  liner.position.y = 0.025;
  const holeDisk = new THREE.Mesh(holeGeo, holeMat);
  holeDisk.position.y = 0.028;
  pinGroup.add(liner, holeDisk);
  disposables.push(linerGeo, linerMat, holeGeo, holeMat);

  // Subtle putting green contour elevation rings around the pin
  for (const cr of [2.4, 4.8]) {
    const cGeo = new THREE.RingGeometry(cr - 0.035, cr + 0.035, 48);
    cGeo.rotateX(-Math.PI / 2);
    const cMat = new THREE.MeshBasicMaterial({ color: isRealistic ? 0xd9f99d : 0xbbf7d0, transparent: true, opacity: isRealistic ? 0.05 : 0.16, depthWrite: false });
    const cMesh = new THREE.Mesh(cGeo, cMat);
    cMesh.position.y = 0.032;
    pinGroup.add(cMesh);
    disposables.push(cGeo, cMat);
  }

  // Configurable glowing dashed 3D Gimme Ring around the cup
  if (gimmeDistanceM > 0.2) {
    const segs = 64;
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const gx = Math.cos(a) * gimmeDistanceM;
      const gz = Math.sin(a) * gimmeDistanceM;
      const gy = field.sampleHeight(pinX + gx, pinZ + gz) - pinY + 0.06;
      ringPts.push(new THREE.Vector3(gx, gy, gz));
    }
    const gLineGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    const gLineMat = new THREE.LineDashedMaterial({ color: 0xe0f2fe, dashSize: 0.38, gapSize: 0.24, transparent: true, opacity: 0.9 });
    const gLine = new THREE.Line(gLineGeo, gLineMat);
    gLine.computeLineDistances();
    gLine.renderOrder = 6;
    pinGroup.add(gLine);
    const gGlowGeo = new THREE.RingGeometry(Math.max(0.25, gimmeDistanceM - 0.12), gimmeDistanceM + 0.08, 48);
    gGlowGeo.rotateX(-Math.PI / 2);
    const gGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, depthWrite: false });
    const gGlow = new THREE.Mesh(gGlowGeo, gGlowMat);
    gGlow.position.y = 0.04;
    pinGroup.add(gGlow);
    disposables.push(gLineGeo, gLineMat, gGlowGeo, gGlowMat);
  }

  // Tall slender flagstick (classic white/gold or candy-cane striped in Candy Land)
  const poleHeight = 4.6;
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.05, poleHeight, 12);
  const poleMat = new THREE.MeshStandardMaterial({
    color: theme === "candy-land" ? 0xfef2f2 : 0xf8fafc,
    roughness: 0.25,
    metalness: 0.35,
  });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.y = poleHeight * 0.5;
  pole.castShadow = true;
  pinGroup.add(pole);
  disposables.push(poleGeo, poleMat);

  // Finial topper
  const finialGeo = new THREE.SphereGeometry(0.1, 12, 10);
  const finialMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.22 });
  const finial = new THREE.Mesh(finialGeo, finialMat);
  finial.position.y = poleHeight + 0.06;
  pinGroup.add(finial);
  disposables.push(finialGeo, finialMat);

  // Waving numbered flag pennant
  const flagGeo = new THREE.PlaneGeometry(1.45, 0.9, 10, 4);
  flagGeo.translate(0.74, 0, 0);
  const flagTex = createFlagTexture(hole.holeNumber, palette);
  const flagMat = new THREE.MeshStandardMaterial({
    map: flagTex ?? undefined,
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.55,
  });
  const flagPennant = new THREE.Mesh(flagGeo, flagMat);
  flagPennant.position.set(0.03, poleHeight - 0.52, 0);
  flagPennant.castShadow = true;
  pinGroup.add(flagPennant);
  disposables.push(flagGeo, flagMat);
  if (flagTex) disposables.push(flagTex);

  // Floating Yardage & Elevation Beacon above the Pin
  // What the board says: whole metres from afar; within BEACON_FINE_M of the pin the distance to the
  // decimetre and a climb or fall of under a metre in centimetres, as the putting read-out has them.
  // Drawn anew only when what it says has changed; returns whether it was.
  const BEACON_FINE_M = 20;
  let beaconSays = "";
  let beaconUnder = false;
  let beaconDrawn: [string, -1 | 0 | 1, string] = ["", 0, ""];
  const drawBeacon = (distanceM: number, elevDeltaM: number): boolean => {
    if (!beaconCanvas) return false;
    const fine = distanceM < BEACON_FINE_M;
    const distText = fine ? `${L(distanceM.toFixed(1).replace(".", ","), distanceM.toFixed(1))}m` : `${Math.max(1, Math.round(distanceM))}m`;
    const cm = Math.round(elevDeltaM * 100);
    const inCm = fine && Math.abs(cm) < 100;
    const elev = inCm ? cm : Math.round(elevDeltaM);
    const elevText = `${Math.abs(elev)}${inCm ? "cm" : "m"}`;
    const says = `${distText} ${Math.sign(elev)} ${elevText}`;
    if (says === beaconSays) return false;
    beaconSays = says;
    beaconDrawn = [distText, Math.sign(elev) as -1 | 0 | 1, elevText];
    drawPinBeaconCanvas(beaconCanvas, ...beaconDrawn, beaconAccent, beaconUnder);
    return true;
  };
  // (the board's height as a part of the picture's; the card is the upper half of it)
  const BEACON_SCREEN_HEIGHT = 0.13;
  // (where its pointer's tip is on the flagstick, in metres over the green: just over the stick,
  //  and no lower than this when it has to come down into view)
  const BEACON_TOP_M = poleHeight + 0.75;
  const BEACON_LOWEST_M = 1;
  // (the card's top stays this far under the picture's top edge, as a part of the picture's height:
  //  clear of the buttons along the top)
  const BEACON_HEADROOM = 0.11;
  const stickFoot = new THREE.Vector4();
  const stickUp = new THREE.Vector4();
  const viewProjection = new THREE.Matrix4();
  /** Sizes and places the board for the camera about to draw it (every frame, and for every camera). */
  const placeBeacon = (board: THREE.Sprite, camera: THREE.Camera) => {
    const cam = camera as THREE.PerspectiveCamera;
    if (!cam.isPerspectiveCamera) return;
    // (not size-attenuated: a scale of 1 is a metre at a metre from the eye)
    const h = BEACON_SCREEN_HEIGHT * 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5);
    board.scale.set(h * 0.8, h, 1);
    // The stick in clip space: its foot, and what a metre up it adds. The height on the stick whose
    // place in the picture leaves room for the board above it is where the two meet.
    viewProjection.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(pinGroup.matrixWorld);
    stickFoot.set(0, 0, 0, 1).applyMatrix4(viewProjection);
    stickUp.set(0, 1, 0, 0).applyMatrix4(viewProjection);
    const highest = 1 - 2 * BEACON_HEADROOM - 2 * BEACON_SCREEN_HEIGHT;
    let at = BEACON_TOP_M;
    const topW = stickFoot.w + at * stickUp.w;
    if (topW <= 0 || (stickFoot.y + at * stickUp.y) / topW > highest) {
      const rise = stickUp.y - highest * stickUp.w;
      at = rise > 1e-6 ? (highest * stickFoot.w - stickFoot.y) / rise : BEACON_LOWEST_M;
      at = Math.min(BEACON_TOP_M, Math.max(BEACON_LOWEST_M, at));
    }
    // No room over the pin even low on the stick (the pin is near the top of the picture, as from
    // the high view): the board hangs under the pin, its pointer up to the cup. Decided by the
    // camera the game is seen with only: a pond's mirror camera, upside down, has no say.
    if (cam.matrixWorld.elements[5] > 0) {
      const atW = stickFoot.w + at * stickUp.w;
      const over = atW > 0 ? (stickFoot.y + at * stickUp.y) / atW - highest : 1;
      // (a little further before it turns than before it turns back: no flicker at the edge)
      const under = stickFoot.w > 0 && over > (beaconUnder ? 0.02 : 0.06);
      if (under !== beaconUnder) {
        beaconUnder = under;
        if (beaconCanvas && beaconTex) {
          drawPinBeaconCanvas(beaconCanvas, ...beaconDrawn, beaconAccent, beaconUnder);
          beaconTex.needsUpdate = true;
        }
      }
    }
    board.center.y = beaconUnder ? 1 : 0;
    board.position.y = beaconUnder ? -0.3 : at;
    board.updateMatrix();
    board.matrixWorld.multiplyMatrices(pinGroup.matrixWorld, board.matrix);
  };

  let beaconCanvas: HTMLCanvasElement | null = null;
  let beaconTex: THREE.CanvasTexture | null = null;
  let beaconSprite: THREE.Sprite | null = null;
  const beaconAccent =
    theme === "space-hop"
      ? "#38bdf8"
      : theme === "candy-land"
        ? "#f472b6"
        : theme === "block-valley"
          ? "#4ade80"
          : theme === "zombie-garden"
            ? "#a3e635"
            : "#ff6b2b";

  if (typeof document !== "undefined") {
    beaconCanvas = document.createElement("canvas");
    beaconCanvas.width = 512;
    beaconCanvas.height = 640;
    const initDist = Math.hypot(pinX - hole.teePos[0], pinZ - hole.teePos[1]);
    const initElev = pinY - teeY;
    drawBeacon(initDist, initElev);

    beaconTex = new THREE.CanvasTexture(beaconCanvas);
    beaconTex.colorSpace = THREE.SRGBColorSpace;
    beaconTex.needsUpdate = true;
    // The distance board is a marker on the screen, not a thing on the course. It is the same size
    // on the screen however far off the pin is (it was a board of at most 17.5 m, and from a par
    // five's tee a speck over the green), and is neither fogged nor tone mapped. Its pointer's tip
    // is just over the flagstick; near the pin, where that is above the picture, the board comes
    // down the stick as far as keeps its card in view, and where the pin itself is near the top of
    // the picture (the high view) it hangs under the pin instead (see placeBeacon).
    const beaconMat = new THREE.SpriteMaterial({
      map: beaconTex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
      fog: false,
      toneMapped: false,
    });
    beaconSprite = new THREE.Sprite(beaconMat);
    beaconSprite.renderOrder = 25;
    // (its size in the scene is a few centimetres at a metre: not to be culled by that)
    beaconSprite.frustumCulled = false;
    beaconSprite.center.set(0.5, 0);
    beaconSprite.position.set(0, BEACON_TOP_M, 0);
    const board = beaconSprite;
    board.onBeforeRender = (_renderer, _scene, camera) => placeBeacon(board, camera);
    if (realisticGround) {
      // (drawn over the finished picture: behind no haze, and the pond does not mirror it)
      board.layers.set(REALISTIC_OVERLAY_LAYER);
      realisticOverlays.add(board);
      disposables.push({ dispose: () => realisticOverlays.delete(board) });
    }
    pinGroup.add(beaconSprite);
    disposables.push(beaconTex, beaconMat);
  }

  let screenBeacon = false;
  const useScreenBeacon = () => {
    screenBeacon = true;
    if (beaconSprite) beaconSprite.visible = false;
  };
  const updateBeacon = (distanceM: number, elevDeltaM: number) => {
    if (!beaconSprite) return;
    if (screenBeacon) { beaconSprite.visible = false; return; }
    if (distanceM < 3.5) {
      beaconSprite.visible = false;
      return;
    }
    beaconSprite.visible = true;
    if (drawBeacon(distanceM, elevDeltaM) && beaconTex) beaconTex.needsUpdate = true;
  };

  // Optional bridge across fairway water hazard
  const bridgeSpan = courseBridgeSpan(field);
  if (bridgeSpan) group.add(buildCourseBridge(palette.bridgeStyle, bridgeSpan, field, disposables));

  const flagBasePos = (flagGeo.attributes.position as THREE.BufferAttribute).array.slice();

  let blockWorld: BuiltBlockWorld | null = null;
  if (field.block) {
    blockWorld = buildBlockWorld(field);
    group.add(blockWorld.group);
    disposables.push(blockWorld);
  }

  return {
    group,
    terrainMesh,
    waterMesh,
    flagPennant,
    updateBeacon,
    useScreenBeacon,
    update(t: number, windDirRad = 0, windSpeedMs = 0) {
      if (waterTimeUniform) {
        waterTimeUniform.value = t;
      }
      if (realisticWater) realisticWater.update(t);
      if (blockWorld) blockWorld.update(t);
      if (waterTex) {
        waterTex.offset.x = (t * 0.035) % 1;
        waterTex.offset.y = (t * 0.022) % 1;
      }
      // Orient flag pennant into live wind direction and scale cloth flutter with wind speed
      const windAmp = Math.max(0.35, Math.min(2.2, 0.35 + windSpeedMs * 0.22));
      const windFreq = 4.6 + windSpeedMs * 0.7;
      if (windSpeedMs > 0.05) {
        const flagYaw = Math.atan2(-Math.cos(windDirRad), Math.sin(windDirRad));
        flagPennant.rotation.y = -flagYaw;
      }
      const fpos = flagGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fpos.count; i++) {
        const fx = flagBasePos[i * 3];
        const fy = flagBasePos[i * 3 + 1];
        const wave = Math.sin(t * windFreq - fx * 3.8 + fy * 1.4) * 0.14 * windAmp * (fx / 1.45);
        fpos.setZ(i, wave);
      }
      fpos.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

