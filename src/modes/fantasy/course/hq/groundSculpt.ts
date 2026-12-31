// Port of Unreal HQ terrain sculpting (HqCourseArch::SculptGroundHeight plus the bunker lip/bowl
// offset in AHqWorld::BuildGround). Applied once to CourseField.sampleHeight so physics, click aim,
// plants, cameras and the Unreal packet all read the same ground the realistic/cartoon styles draw.
import type { GroundMetrics } from "../realistic/groundData";

const PERM = [63, 9, 212, 205, 31, 128, 72, 59, 137, 203, 195, 170, 181, 115, 165, 40, 116, 139, 175, 225, 132, 99, 222, 2, 41, 15, 197, 93, 169, 90, 228, 43, 221, 38, 206, 204, 73, 17, 97, 10, 96, 47, 32, 138, 136, 30, 219, 78, 224, 13, 193, 88, 134, 211, 7, 112, 176, 19, 106, 83, 75, 217, 85, 0, 98, 140, 229, 80, 118, 151, 117, 251, 103, 242, 81, 238, 172, 82, 110, 4, 227, 77, 243, 46, 12, 189, 34, 188, 200, 161, 68, 76, 171, 194, 57, 48, 247, 233, 51, 105, 5, 23, 42, 50, 216, 45, 239, 148, 249, 84, 70, 125, 108, 241, 62, 66, 64, 240, 173, 185, 250, 49, 6, 37, 26, 21, 244, 60, 223, 255, 16, 145, 27, 109, 58, 102, 142, 253, 120, 149, 160, 124, 156, 79, 186, 135, 127, 14, 121, 22, 65, 54, 153, 91, 213, 174, 24, 252, 131, 192, 190, 202, 208, 35, 94, 231, 56, 95, 183, 163, 111, 147, 25, 67, 36, 92, 236, 71, 166, 1, 187, 100, 130, 143, 237, 178, 158, 104, 184, 159, 177, 52, 214, 230, 119, 87, 114, 201, 179, 198, 3, 248, 182, 39, 11, 152, 196, 113, 20, 232, 69, 141, 207, 234, 53, 86, 180, 226, 74, 150, 218, 29, 133, 8, 44, 123, 28, 146, 89, 101, 154, 220, 126, 155, 122, 210, 168, 254, 162, 129, 33, 18, 209, 61, 191, 199, 157, 245, 55, 164, 167, 215, 246, 144, 107, 235];

function grad2(h: number, x: number, y: number): number {
  switch (h & 7) {
    case 0: return x;
    case 1: return x + y;
    case 2: return y;
    case 3: return -x + y;
    case 4: return -x;
    case 5: return -x - y;
    case 6: return -y;
    default: return x - y;
  }
}
const smoothCurve = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Exact port of FMath::PerlinNoise2D. */
export function uePerlin2D(px: number, py: number): number {
  const xfl = Math.floor(px), yfl = Math.floor(py);
  const xi = (xfl | 0) & 255, yi = (yfl | 0) & 255;
  const x = px - xfl, y = py - yfl;
  const aa = PERM[xi] + yi, ba = PERM[xi + 1] + yi;
  const u = smoothCurve(x), v = smoothCurve(y);
  return lerp(
    lerp(grad2(PERM[aa], x, y), grad2(PERM[ba], x - 1, y), u),
    lerp(grad2(PERM[aa + 1], x, y - 1), grad2(PERM[ba + 1], x - 1, y - 1), u),
    v,
  );
}

const noise = (x: number, z: number, wavelength: number, seed: number): number =>
  uePerlin2D(x / wavelength + seed * 0.731, z / wavelength - seed * 0.417);

const smoothstep = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Byte quantisation of the surface maps, as hqHole.ts stores them and Unreal decodes them.
const qFair = (sd: number): number => (Math.max(0, Math.min(255, Math.round(128 + sd * 10))) - 128) / 10;
const qNorm = (n: number): number => Math.max(0, Math.min(255, Math.round(n * 100))) / 100;

const NOT_SCULPTED = new Set(["block-kingdom", "block-valley", "space-hop", "driving-range", "goal-shots", "bowling", "dart", "bullseye", "mini-golf", "boss-battle", "blockkaos"]);

/** Mirrors HqCourseArch::IsEnabledFor for the course themes (surface data always exists for golf holes). */
export function sculptEnabledForTheme(theme: string): boolean {
  return !NOT_SCULPTED.has(theme);
}


/**
 * Height offset the Unreal realistic/cartoon terrain adds on top of the raw heightfield at (x, z).
 * m must be the drawn surface metrics (surfaceMetrics(x, z, out, true)), the ones stored in the packet.
 */
export function sculptOffset(theme: string, holeNumber: number, x: number, z: number, m: GroundMetrics): number {
  if (!sculptEnabledForTheme(theme)) return 0;
  const fw = qFair(m.fairwaySd);
  const gr = qNorm(m.greenNorm);
  // Sample the bowl continuously. Quantizing the normalized radius before
  // applying both lip profiles creates centimetre steps under a resting ball.
  const bk = Math.max(0, Math.min(2.55, m.bunkerNorm));
  const te = qFair(m.teeSd);
  const wa = qNorm(m.waterNorm);
  let d = 0;
  if (!(fw <= 0.4 || gr <= 1.04 || te <= 0.2)) {
    if (bk < 1.0) {
      const depth = theme === "old-heath" ? 1.18 : theme === "cliff-coast" ? 1.05 : theme === "magic-golf" ? 0.68 : 0.92;
      d -= depth * smoothstep(0.0, 0.52, 1.0 - bk);
    } else {
      if (bk < 1.32) d += 0.26 * Math.sin(Math.PI * ((bk - 1.0) / 0.32));
      if (wa < 1.08) {
        d -= lerp(0.0, 1.15, smoothstep(1.08, 0.45, wa));
      } else {
        if (te > 0.2 && te < 6.0 && bk > 1.2 && wa > 1.12) {
          if (te < 3.6) d += 0.22 * Math.sin(Math.PI * ((te - 0.2) / 3.4));
          else d -= 0.11 * Math.sin(Math.PI * ((te - 3.6) / 2.4));
        }
        if (fw > 4.5 && gr > 1.30 && te > 4.5 && bk > 1.25 && wa > 1.15) {
          let mask = smoothstep(4.5, 22.0, Math.min(fw, te));
          if (theme === "cliff-coast" && wa < 1.65) mask *= smoothstep(1.15, 1.65, wa);
          const seed = holeNumber * 3.7;
          const n1 = noise(x, z, 54.0, seed);
          const n2 = noise(x, z, 26.0, seed + 9.3);
          const amp = theme === "cliff-coast" ? 5.2 : theme === "autumn-ridge" ? 4.4 : theme === "old-heath" ? 3.8 : 4.2;
          d += ((0.55 + 0.45 * n1) * amp + n2 * (amp * 0.28)) * mask;
        }
      }
    }
  }
  // (never on the fairway, green or tee core, which must stay exactly as played before)
  const core = fw <= 0.4 || gr <= 1.04 || te <= 0.2 || fw <= 0 || gr <= 1.0 || te <= 0;
  if (core) return d;
  if (bk >= 0.99 && bk <= 1.26) d += 0.10 * Math.sin(((bk - 0.99) / 0.27) * Math.PI);
  else if (bk < 0.97) d -= 0.08 * smoothstep(0.97, 0.84, bk);
  return d;
}
