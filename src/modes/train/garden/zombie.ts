// The garden's zombies: they have lain in the flower bed for a hundred years, and it shows. Three of them (the tall
// one in the torn hoodie, the broad one in dungarees, the thin one in the long coat), sculpted in sculpt.ts: hollow
// cheeks, glowing eyes, ragged clothes, and moss and mushrooms where the garden has grown over them.
// Everyone faces +z and is about 2.6 m tall. Parts: head, leftArm, rightArm, leftLeg, rightLeg.
import * as THREE from "three";
import { castShadows, Kit, weld } from "../../shared/figureKit";
import { ball, castSculpture, egg, limb, noise, sculpt, smax, smin, type Paint, type Sculpture } from "../../shared/sculpt";

export type ZombieBuild = {
  /** Broad or narrow, and how far it stoops. */
  wide: number;
  stoop: number;
  belly: number;
  head: number;
  eyes: number;
  dress: "hoodie" | "dungarees" | "coat" | "jacket";
  hair: number;
  /** The other garment: trousers, or the shirt under the dungarees. */
  second: number;
  skin: readonly [number, number, number];
};

export const ZOMBIES: readonly ZombieBuild[] = [
  { wide: 0.94, stoop: 0.12, belly: 0, head: 0.95, eyes: 0xc6ff3d, dress: "hoodie", hair: 0x2a2118, second: 0x39434f, skin: [0.2, 0.29, 0.13] },
  { wide: 1.3, stoop: 0.17, belly: 0.13, head: 1, eyes: 0xffa62e, dress: "dungarees", hair: 0x5a3a1c, second: 0x8f8a7a, skin: [0.23, 0.27, 0.19] },
  { wide: 0.86, stoop: 0.15, belly: 0, head: 0.93, eyes: 0x62ffe0, dress: "coat", hair: 0x4a4550, second: 0x4a4038, skin: [0.23, 0.32, 0.29] },
];

/** The big ones: twice the size and half as talkative. */
export const GIANT: ZombieBuild = { wide: 1.3, stoop: 0.14, belly: 0.12, head: 1, eyes: 0xff6a2a, dress: "jacket", hair: 0x2a2420, second: 0x39434f, skin: [0.21, 0.28, 0.16] };

const rgb = (hex: number): [number, number, number] => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const DIRT = rgb(0x4a3a28);
const MOSS = rgb(0x5a7a2a);

/** Mixes `to` into the spot. */
const stain = (o: Float32Array, to: readonly number[], k: number): void => {
  const t = Math.min(1, Math.max(0, k));
  for (let i = 0; i < 3; i++) o[i] += (to[i] - o[i]) * t;
  o[3] *= 1 - t;
};
const set = (o: Float32Array, c: readonly number[], garment = 0): void => {
  o[0] = c[0];
  o[1] = c[1];
  o[2] = c[2];
  o[3] = garment;
};

function skinPaint(b: ZombieBuild, x: number, y: number, z: number, o: Float32Array): void {
  const n = noise(x * 9, y * 9, z * 9);
  const fine = noise(x * 34, y * 34, z * 34);
  const [r, g, bl] = b.skin;
  const k = 0.78 + n * 0.32 + fine * 0.14;
  set(o, [r * k, g * k, bl * k]);
  stain(o, [0.2, 0.09, 0.16], (noise(x * 6 + 5, y * 6, z * 6) - 0.55) * 1.9); // old bruises
}

function clothPaint(o: Float32Array, base: number, x: number, y: number, z: number, low: number): void {
  const weave = noise(x * 60, y * 60, z * 60) * 0.12 + noise(x * 7, y * 7, z * 7) * 0.22;
  set(o, [0, 0, 0], base * (0.72 + weave));
  // earth, most of it low down, and moss in patches
  stain(o, DIRT, (noise(x * 5 + 9, y * 4, z * 5) - 0.36) * 1.15 * low);
  stain(o, MOSS, (noise(x * 4, y * 4 + 7, z * 4) - 0.66) * 2.2);
}

// ---------------------------------------------------------------------------------------------- the parts

/** How coarse they are modelled just now: 1 for those who come close, 2 where they stand in dozens. */
let grain = 1;

function torso(b: ZombieBuild): Sculpture {
  const w = b.wide;
  const chestZ = 0.03 + b.stoop * 0.45;
  const topZ = 0.02 + b.stoop;
  const coat = b.dress === "coat";
  const body = (x: number, y: number, z: number) => {
    let d = limb(x / w, y, z, [0, 1.12, 0], [0, 1.6, chestZ], 0.2, 0.235) * Math.min(1, w);
    d = smin(d, limb(x, y, z, [-0.3 * w, 1.82, topZ], [0.3 * w, 1.8, topZ], 0.115, 0.115), 0.16);
    if (b.belly) d = smin(d, egg(x, y - 1.32, z - 0.13, 0.33 * w, 0.27, 0.27 + b.belly), 0.1);
    return smin(d, limb(x, y, z, [0, 1.84, topZ], [0, 2.06, topZ + 0.07], 0.115, 0.095), 0.07);
  };
  const ribs = (x: number, y: number, z: number) => (z > 0 && y > 1.28 && y < 1.68 ? Math.sin(y * 62 - Math.abs(x) * 9) * 0.011 * Math.min(1, Math.abs(x) * 9) : 0);
  const skin = (x: number, y: number, z: number) => body(x, y, z) + ribs(x, y, z);
  const folds = (x: number, y: number, z: number) => Math.sin(y * 24 + Math.abs(x) * 15 + noise(x * 5, y * 5, z * 5) * 9) * 0.0125 + (noise(x * 14, y * 10, z * 14) - 0.5) * 0.034;
  const ragged = (x: number, z: number, deep: number) => {
    const a = Math.atan2(x, z);
    return noise(a * 5 + 11, 3, w * 7) * deep + Math.abs(((a * 3.2 + 9) % 1) - 0.5) * deep * 0.55;
  };
  const garment = (x: number, y: number, z: number) => {
    let d = body(x, y, z) - 0.036 + folds(x, y, z);
    if (coat) {
      // the coat hangs open, and goes down to the knees
      d = smin(d, limb(x / 1.1, y, z * 1.12, [0, 1.25, 0.01], [0, 0.55, -0.01], 0.235, 0.33) + folds(x, y * 0.4, z) * 1.8 + Math.sin(Math.atan2(x, z) * 9) * 0.014, 0.05);
      d = smax(d, -(limb(x, y, z, [0.02, 0.3, 0.42], [0.0, 1.72, 0.42 + b.stoop * 0.4], 0.2, 0.12)), 0.03);
      d = smax(d, 0.55 + ragged(x, z, 0.24) - y, 0.012);
      const inner = limb(x / 1.1, y, z * 1.12, [0, 1.25, 0.01], [0, 0.4, -0.01], 0.2, 0.295);
      if (y < 1.1) d = Math.max(d, -inner);
      // its collar stands up
      d = Math.min(d, Math.max(Math.abs(limb(x, y, z, [0, 1.84, topZ - 0.02], [0, 2.1, topZ - 0.03], 0.17, 0.215)) - 0.017, 1.84 - y, y - 2.09 + ragged(x, z, 0.05), z - topZ - 0.09));
    } else {
      d = smax(d, 1.0 + ragged(x, z, 0.2) - y, 0.012);
      d = smax(d, -limb(x, y, z, [0, 1.98, topZ + 0.12], [0, 1.78, topZ + 0.2], 0.12, 0.07), 0.02);
      // a hole one can count the ribs through
      if (b.dress !== "jacket") d = smax(d, -(egg(x + 0.17 * w, y - 1.45, z - 0.28, 0.1, 0.135, 0.2) + (noise(x * 22, y * 22, 2) - 0.5) * 0.06), 0.012);
      if (b.dress === "hoodie") {
        // the hood lies in a roll at the back of the neck, the pocket hangs
        d = smin(d, Math.max(egg(x, y - 1.93, z - topZ + 0.12, 0.23, 0.13, 0.17), -egg(x, y - 1.98, z - topZ + 0.04, 0.15, 0.12, 0.15)), 0.04);
        d = smin(d, egg(x, y - 1.24, z - 0.2, 0.17, 0.09, 0.07), 0.02);
      }
    }
    return d;
  };
  // dungarees go outside the shirt: bib, braces and all
  const bib = (x: number, y: number, z: number) => {
    if (b.dress !== "dungarees") return 1;
    const shell = body(x, y, z) - 0.062 + folds(x, y, z) * 0.7;
    const front = Math.max(shell, y - 1.36 - (z > 0 && Math.abs(x) < 0.21 ? 0.3 : 0), 0.9 - y);
    const brace = Math.max(shell - 0.006, Math.abs(Math.abs(x) - 0.19 - (z < 0 ? (1.8 - y) * 0.1 : 0)) - 0.036, 1.3 - y, x > 0 && z > 0.1 && y > 1.52 ? 0.05 : 0);
    return Math.min(front, brace);
  };
  const field = (x: number, y: number, z: number) => Math.min(skin(x, y, z), garment(x, y, z), bib(x, y, z));
  const paint: Paint = (x, y, z, o) => {
    const s = skin(x, y, z);
    const g = garment(x, y, z);
    const d = bib(x, y, z);
    if (d < g && d < s) {
      clothPaint(o, 0.92, x, y, z, 1.2 - (y - 1) * 0.6);
      if (Math.abs(Math.abs(x) - 0.19) < 0.05 && Math.abs(y - 1.64) < 0.035 && z > 0) set(o, [0.75, 0.55, 0.2]);
    } else if (g < s) {
      clothPaint(o, b.dress === "dungarees" ? 1 : 0.95, x, y, z, 1.3 - (y - 1) * 0.7);
      if (b.dress === "dungarees") {
        // the shirt is checked
        const line = (t: number) => (Math.abs(((t * 7.5) % 1 + 1) % 1 - 0.5) < 0.16 ? 1 : 0);
        const c = rgb(b.second);
        const k = 1 - 0.32 * (line(y + 0.02) + line(x + z * 0.6));
        set(o, [c[0] * k * 1.25, c[1] * k * 0.95, c[2] * k * 0.75]);
        stain(o, DIRT, (noise(x * 5, y * 5, z * 5) - 0.45) * 1.2);
      }
      if (coat && y < 1.05 && g > -0.01 && Math.hypot(x, z) < 0.26) stain(o, [0.05, 0.04, 0.04], 0.6);
    } else {
      skinPaint(b, x, y, z, o);
      if (coat || b.dress === "hoodie") stain(o, [0.16, 0.07, 0.08], ribs(x, y, z) > 0.004 ? 0.45 : 0);
    }
  };
  return sculpt([-0.62, coat ? 0.5 : 0.94, -0.5], [0.62, 2.16, 0.62], 0.033 * grain, field, paint);
}

function leg(b: ZombieBuild, side: number): Sculpture {
  // (the hip is at the origin; the foot stands 1.1 below)
  const w = b.wide > 1.1 ? 1.22 : 1;
  const bare = b.dress === "hoodie" && side > 0;
  const knee = [side * 0.02, -0.5, 0.06];
  const ankle = [side * 0.01, -0.95, -0.02];
  const flesh = (x: number, y: number, z: number) => {
    let d = smin(limb(x, y, z, [0, 0, 0], knee, 0.12 * w, 0.075), limb(x, y, z, knee, ankle, 0.075, 0.05), 0.05);
    if (bare) {
      d = smin(d, limb(x, y, z, [ankle[0], -1.02, -0.05], [ankle[0], -1.06, 0.16], 0.062, 0.05), 0.05);
      for (let i = -2; i <= 2; i++) d = smin(d, limb(x, y, z, [ankle[0] + i * 0.028, -1.06, 0.17], [ankle[0] + i * 0.036, -1.075, 0.255 - Math.abs(i + side) * 0.014], 0.024, 0.021), 0.012);
    }
    return d;
  };
  const torn = (x: number, z: number) => noise(Math.atan2(x, z + 0.02) * 4 + side * 5, 8, 3) * 0.26 + Math.abs(((Math.atan2(x, z) * 2.4 + 9) % 1) - 0.5) * 0.14;
  const trousers = (x: number, y: number, z: number) => {
    const f = Math.sin(y * 26 + x * 16 + noise(x * 6, y * 6, z * 6) * 7) * 0.0145;
    const d = smin(limb(x, y, z, [0, 0.02, 0], knee, 0.158 * w, 0.112 * w), limb(x, y, z, knee, ankle, 0.112 * w, 0.112 * w), 0.05) + f;
    const hole = egg(x - side * 0.02, y + 0.48, z - 0.17, 0.065, 0.085, 0.1) + (noise(x * 25, y * 25, 5) - 0.5) * 0.04;
    return smax(smax(d, -0.98 + (bare ? 0.12 : 0) + torn(x, z) - y, 0.012), -hole, 0.01);
  };
  const boot = (x: number, y: number, z: number) => {
    if (bare) return 1;
    let d = limb(x, y, z, [ankle[0], -0.72, -0.02], [ankle[0], -0.98, -0.02], 0.115 * w, 0.1 * w);
    d = smin(d, egg(x - ankle[0], y + 1.02, z - 0.1, 0.115 * w, 0.095, 0.2), 0.05);
    d = Math.min(d, Math.max(egg(x - ankle[0], y + 1.06, z - 0.09, 0.13 * w, 0.09, 0.225), y + 1.035));
    return Math.max(d, y + 0.7 + noise(x * 14, 2, z * 14) * 0.05, -1.105 - y);
  };
  const field = (x: number, y: number, z: number) => Math.min(flesh(x, y, z), trousers(x, y, z), boot(x, y, z));
  const paint: Paint = (x, y, z, o) => {
    const f = flesh(x, y, z);
    const t = trousers(x, y, z);
    const s = boot(x, y, z);
    if (s < f && s < t) {
      const k = 0.75 + noise(x * 20, y * 20, z * 20) * 0.4;
      set(o, y < -1.035 ? [0.05, 0.045, 0.04] : b.dress === "dungarees" ? [0.12 * k, 0.2 * k, 0.12 * k] : [0.16 * k, 0.1 * k, 0.07 * k]);
      stain(o, DIRT, (noise(x * 6, y * 6, z * 6) - 0.3) * 1.1);
    } else if (t < f) {
      clothPaint(o, 0.9, x, y, z, 0.5 - y * 0.95);
      if (b.dress === "hoodie" || b.dress === "coat") {
        const c = rgb(b.second);
        for (let i = 0; i < 3; i++) o[i] += o[3] * c[i];
        o[3] = 0;
      }
    } else skinPaint(b, x, y, z, o);
  };
  return sculpt([-0.24, -1.13, -0.24], [0.24, 0.16, 0.36], 0.032 * grain, field, paint);
}

function arm(b: ZombieBuild, side: number): Sculpture {
  // (the shoulder is at the origin, the arm reaches forwards; one hangs lower than the other)
  const w = b.wide > 1.1 ? 1.3 : 1;
  const low = side > 0 ? 0.12 : 0;
  const elbow = [side * 0.07, -0.14 - low * 0.5, 0.4];
  const wrist = [side * 0.0, -0.1 - low, 0.82];
  const sleeveless = b.dress === "hoodie" && side < 0;
  const flesh = (x: number, y: number, z: number) => {
    let d = smin(limb(x, y, z, [0, 0, 0], elbow, 0.095 * w, 0.06 * w), limb(x, y, z, elbow, wrist, 0.066 * w, 0.044 * w), 0.05);
    d = smin(d, egg(x - wrist[0], y - wrist[1] + 0.015, z - wrist[2] - 0.085, 0.072 * w, 0.034 * w, 0.09), 0.035);
    if (z > wrist[2]) {
      for (let i = 0; i < 4; i++) {
        const fx = wrist[0] + (i - 1.5) * 0.038 * w;
        const long = 0.1 + (i === 1 || i === 2 ? 0.025 : 0);
        const mid = [fx * 1.06 + (i - 1.5) * 0.008, wrist[1] - 0.015 + (i % 2) * 0.012, wrist[2] + 0.15 + long * 0.55];
        d = smin(d, limb(x, y, z, [fx, wrist[1] - 0.012, wrist[2] + 0.14], mid, 0.021 * w, 0.02 * w), 0.014);
        d = smin(d, limb(x, y, z, mid, [mid[0] * 1.02, mid[1] - 0.085, mid[2] + 0.045], 0.02 * w, 0.013 * w), 0.01);
      }
      const t = [wrist[0] - side * 0.1 * w, wrist[1] - 0.04, wrist[2] + 0.12];
      d = smin(d, limb(x, y, z, [wrist[0] - side * 0.045, wrist[1] - 0.01, wrist[2] + 0.04], t, 0.025 * w, 0.021 * w), 0.02);
      d = smin(d, limb(x, y, z, t, [t[0], t[1] - 0.045, t[2] + 0.055], 0.02 * w, 0.013 * w), 0.01);
    }
    // sinews
    return d + Math.sin(Math.atan2(x - elbow[0], y - elbow[1]) * 5) * 0.0035;
  };
  const sleeve = (x: number, y: number, z: number) => {
    const f = Math.sin(z * 24 + x * 13 + noise(x * 6, y * 6, z * 6) * 7) * 0.014;
    const d = smin(limb(x, y, z, [0, 0, 0], elbow, 0.137 * w, 0.105 * w), limb(x, y, z, elbow, wrist, 0.105 * w, 0.105 * w), 0.05) + f;
    const end = (sleeveless ? 0.2 : b.dress === "dungarees" ? 0.5 : 0.76) - noise(Math.atan2(x, y) * 3 + side * 4, 5, 2) * 0.22;
    return smax(d, z - end, 0.012);
  };
  const field = (x: number, y: number, z: number) => Math.min(flesh(x, y, z), sleeve(x, y, z));
  const paint: Paint = (x, y, z, o) => {
    if (sleeve(x, y, z) < flesh(x, y, z)) {
      clothPaint(o, 0.95, x, y, z, 0.7);
      if (b.dress === "dungarees") {
        const line = (t: number) => (Math.abs(((t * 7.5) % 1 + 1) % 1 - 0.5) < 0.16 ? 1 : 0);
        const c = rgb(b.second);
        const k = 1 - 0.32 * (line(z) + line(x + y));
        set(o, [c[0] * k * 1.25, c[1] * k * 0.95, c[2] * k * 0.75]);
        stain(o, DIRT, (noise(x * 5, y * 5, z * 5) - 0.5) * 1.2);
      }
      return;
    }
    skinPaint(b, x, y, z, o);
    // earth on the hands, and black nails
    stain(o, DIRT, (z - wrist[2] + 0.02) * 2.6);
    if (z > wrist[2] + 0.24) stain(o, [0.05, 0.05, 0.04], 0.75);
  };
  return sculpt([-0.3, -0.42, -0.2], [0.3, 0.2, 1.14], 0.0225 * grain, field, paint);
}

function skull(b: ZombieBuild): Sculpture {
  const tilt = b.dress === "coat" ? -0.03 : 0.02;
  const face = (x: number, y: number, z: number) => {
    const a = Math.abs(x);
    let d = egg(x, y - 0.06, z + 0.03, 0.245, 0.27, 0.275);
    d = smin(d, egg(x - tilt, y + 0.215, z - 0.09, 0.165, 0.13, 0.16), 0.13); // the jaw hangs
    d = smin(d, limb(x, y, z, [0, -0.1, -0.08], [0, -0.32, -0.05], 0.13, 0.105), 0.08);
    d = smin(d, limb(a, y, z, [0.02, 0.085, 0.262], [0.17, 0.105, 0.185], 0.04, 0.042), 0.05); // brows
    d = smin(d, egg(a - 0.165, y + 0.06, z - 0.165, 0.062, 0.045, 0.06), 0.06); // cheekbones
    d = smin(d, limb(x, y, z, [0, 0.05, 0.255], [0.012, -0.06, 0.315], 0.026, 0.036), 0.03);
    d = smin(d, egg(a - 0.03, y + 0.07, z - 0.3, 0.024, 0.02, 0.026), 0.02);
    d = smax(d, -egg(a - 0.105, y - 0.015, z - 0.285, 0.072, 0.062, 0.085), 0.035); // sockets
    d = smax(d, -egg(a - 0.215, y + 0.165, z - 0.13, 0.05, 0.085, 0.09), 0.07); // hollow cheeks
    d = smax(d, -egg(x - tilt * 0.6, y + 0.185 + a * 0.12, z - 0.27, 0.108, 0.062, 0.13), 0.022); // and the mouth stands open
    // one ear is whole, the other has a bite taken out of it
    let ear = smax(egg(a - 0.262, y + 0.005, z + 0.01, 0.034, 0.085, 0.056), -egg(a - 0.285, y - 0.004, z - 0.018, 0.02, 0.05, 0.03), 0.015);
    if (x < 0) ear = smax(ear, -ball(x + 0.28, y - 0.07, z, 0.042), 0.008);
    d = smin(d, ear, 0.02);
    // wrinkles over the brows, and a dent where something hit
    if (y > 0.12 && z > 0.05) d += Math.sin(y * 88 + noise(x * 9, y * 4, 2) * 5) * 0.0045;
    d += (noise(x * 12, y * 12, z * 12) - 0.5) * 0.014;
    return smax(d, -egg(x - 0.17, y - 0.24, z - 0.12, 0.06, 0.035, 0.09), 0.03);
  };
  const hair = (x: number, y: number, z: number) => {
    const a = Math.atan2(x, z);
    const locks = Math.sin(a * 19 + y * 9 + noise(a * 2, y * 5, 1) * 5) * 0.016 - noise(a * 4, y * 6, 4) * 0.02;
    let d = egg(x, y - 0.085, z + 0.05, 0.275, 0.292, 0.297) + locks;
    const line = 0.1 + (z > 0 ? z * 0.42 : z * 1.1) + noise(a * 6, 1, 7) * 0.1;
    if (b.dress === "coat") {
      // long and stringy
      d = Math.min(d, egg(x, y + 0.08, z + 0.1, 0.292, 0.44, 0.25) + locks * 1.8);
      return Math.max(d, (z > 0.06 ? line : -0.36 + noise(a * 9, 3, 1) * 0.22) - y, y < 0.12 ? z - 0.07 - noise(a * 3, 1, 1) * 0.03 : -1);
    }
    return Math.max(d, (b.dress === "dungarees" ? line + 0.1 : line) - y);
  };
  const field = (x: number, y: number, z: number) => Math.min(face(x, y, z), hair(x, y, z));
  const paint: Paint = (x, y, z, o) => {
    if (hair(x, y, z) < face(x, y, z)) {
      const c = rgb(b.hair);
      const k = 0.65 + noise(Math.atan2(x, z) * 14, y * 5, 3) * 0.8;
      set(o, [c[0] * k, c[1] * k, c[2] * k]);
      stain(o, MOSS, (noise(x * 7, y * 7, z * 7) - 0.55) * 2);
      return;
    }
    skinPaint(b, x, y, z, o);
    const a = Math.abs(x);
    // dark round the eyes, darker still in the mouth
    stain(o, [0.13, 0.08, 0.12], 1 - Math.max(0, egg(a - 0.105, y - 0.015, z - 0.27, 0.075, 0.066, 0.085)) * 16);
    const mouth = egg(x - tilt * 0.6, y + 0.185 + a * 0.12, z - 0.27, 0.108, 0.062, 0.13);
    if (mouth < 0.012) stain(o, z < 0.235 ? [0.05, 0.015, 0.02] : [0.2, 0.08, 0.09], 0.92);
    // stitched up over one brow, down to the ear
    if (y > 0.1 && x < -0.03 && z > 0) {
      const along = (x + 0.14) * 0.62 + (y - 0.2) * 0.78;
      const over = (x + 0.14) * 0.78 - (y - 0.2) * 0.62;
      if (Math.abs(along) < 0.095 && (Math.abs(over) < 0.009 || (Math.abs(over) < 0.034 && Math.abs((((along / 0.034) % 1) + 1) % 1 - 0.5) < 0.17))) set(o, [0.035, 0.02, 0.02]);
      else if (Math.abs(along) < 0.1 && Math.abs(over) < 0.045) stain(o, [0.3, 0.1, 0.1], 0.4);
    }
    // a graze over one cheek
    stain(o, [0.33, 0.11, 0.1], 0.7 - Math.max(0, egg(x - 0.16, y + 0.07, z - 0.2, 0.05, 0.028, 0.08)) * 30 - noise(x * 40, y * 40, 1) * 0.5);
  };
  return sculpt([-0.36, -0.42, -0.38], [0.36, 0.4, 0.4], 0.021 * Math.sqrt(grain), field, paint);
}

type Parts = { torso: Sculpture; legs: [Sculpture, Sculpture]; arms: [Sculpture, Sculpture]; head: Sculpture };
const sculptures = new Map<number, (Parts | undefined)[]>();

/** The sculptures of one of the three (made once, for every game that has them). */
export function zombieParts(who: number | "giant", coarse = 1): Parts {
  const i = who === "giant" ? ZOMBIES.length : who % ZOMBIES.length;
  const b = who === "giant" ? GIANT : ZOMBIES[i];
  grain = coarse;
  // Keep the first game loaded from setting every subsequent crowd's detail.
  let made = sculptures.get(coarse);
  if (!made) sculptures.set(coarse, made = []);
  return (made[i] ??= { torso: torso(b), legs: [leg(b, -1), leg(b, 1)], arms: [arm(b, -1), arm(b, 1)], head: skull(b) });
}

/** What the clay cannot do: glowing eyes, teeth, stitches. */
export function faceDetails(k: Kit, head: THREE.Object3D, b: ZombieBuild): void {
  const bone = k.mat(0xb9a878, 0.5);
  const lid = new THREE.Color(...b.skin).multiplyScalar(0.5).getHex();
  for (const s of [-1, 1]) {
    // (a dull glow all over, and a sharp one in the middle)
    k.ball(head, 0.046, k.mat(b.eyes, 0.25, 0, 0.75), [s * 0.105, 0.01, 0.224]);
    k.ball(head, 0.021, k.mat(b.eyes, 0.2, 0, 3.2), [s * 0.1, 0.004, 0.258], [1, 1, 0.6]);
    k.add(head, new THREE.SphereGeometry(0.053, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(lid, 0.7), [s * 0.105, 0.016, 0.223], 1, [-0.3, 0, -s * 0.38]);
    k.add(head, new THREE.SphereGeometry(0.052, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(lid, 0.7), [s * 0.105, -0.004, 0.222], 1, [Math.PI + 0.62, 0, s * 0.12]);
  }
  // a full row of teeth, or nearly, no two alike
  for (const up of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      if ((up < 0 && i === 4) || (up > 0 && (i === 1 || i === 5))) continue;
      const x = (i - 3) * 0.0275;
      const long = 0.026 + ((i * 7 + (up > 0 ? 3 : 0)) % 4) * 0.0065;
      k.add(head, new THREE.ConeGeometry(0.0155, long, 4, 1), bone, [x, -0.19 - up * (0.057 - Math.abs(x) * 0.18) + up * long * 0.4 - Math.abs(x) * 0.12, 0.268 - Math.abs(x) * 0.5], [1, 1, 0.7], [up > 0 ? 0 : Math.PI, Math.PI / 4, x * 1.4]);
    }
  }
}

/** Where the garden has grown over them. */
export function overgrowth(k: Kit, g: THREE.Object3D, who: number): void {
  const b = ZOMBIES[who % ZOMBIES.length];
  const side = who % 2 ? 1 : -1;
  const sx = side * 0.3 * b.wide;
  const sz = b.stoop;
  const moss = [k.mat(0x53762a, 1), k.mat(0x6f9236, 1)];
  for (let i = 0; i < 9; i++) k.add(g, new THREE.IcosahedronGeometry(0.055 + (i % 3) * 0.02, 1), moss[i % 2], [sx + Math.cos(i * 2.4) * 0.024 * i ** 0.8, 1.925 - (i % 4) * 0.012, sz + Math.sin(i * 2.4) * 0.022 * i ** 0.8], [1, 0.6, 1]);
  if (b.dress !== "dungarees") {
    for (const [x, z, s] of [[0, 0, 1], [0.075, 0.05, 0.65], [-0.05, 0.07, 0.5]]) {
      k.tube(g, 0.018 * s, 0.026 * s, 0.13 * s, k.mat(0xe0d4b4, 0.8), [sx + x, 1.97 + 0.05 * s, sz + z], [0, 0, x * -2], 8);
      k.add(g, new THREE.SphereGeometry(0.068 * s, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(b.eyes, 0.55, 0, 0.35), [sx + x * 1.2, 2.02 + 0.05 * s, sz + z], [1, 0.75, 1]);
    }
  } else {
    // a trowel is still stuck in his back pocket, and something is sprouting
    k.tube(g, 0.022, 0.026, 0.16, k.mat(0x7a4a26, 0.7), [-0.24, 1.24, -0.24], [0.35, 0, 0.2], 10);
    for (const s of [-1, 1]) k.ball(g, 0.075, k.mat(0x6fa03a, 0.7), [sx + s * 0.06, 2.06, sz], [1, 0.16, 0.5], [0, 0, s * 0.6]);
    k.tube(g, 0.009, 0.012, 0.13, k.mat(0x5a8a30, 0.8), [sx, 2.0, sz], [0, 0, 0], 6);
  }
}

/** The whole figure without a hat; the hat's place is the group named "crown" on the head. */
export function sculptedZombie(garment: number, who: number, coarse = 1): THREE.Group {
  const i = who % ZOMBIES.length;
  const b = ZOMBIES[i];
  const p = zombieParts(i, coarse);
  // (clothes that have been buried are never quite the colour they were)
  garment = new THREE.Color(garment).lerp(new THREE.Color(0x2c2a28), 0.42).getHex();
  const g = new THREE.Group();
  const k = new Kit(true);
  g.add(castSculpture(p.torso, garment));
  overgrowth(k, g, i);
  const own = [...g.children].slice(1);
  const plants = new THREE.Group();
  plants.add(...own);
  weld(plants);
  g.add(plants);
  ([["leftLeg", -1], ["rightLeg", 1]] as const).forEach(([name, s], n) => {
    const l = castSculpture(p.legs[n], garment);
    l.name = name;
    l.position.set(s * 0.155 * b.wide, 1.1, 0);
    g.add(l);
  });
  ([["leftArm", -1], ["rightArm", 1]] as const).forEach(([name, s], n) => {
    const a = castSculpture(p.arms[n], garment);
    a.name = name;
    a.position.set(s * 0.33 * b.wide, 1.8, b.stoop + 0.01);
    g.add(a);
  });
  // what is left of their armour: a battered plate over one shoulder, a strap across the chest, a guard on one arm
  const side = i % 2 ? -1 : 1;
  const iron = k.mat(0x3a424c, 0.42, 0.75);
  const bronze = k.mat(0xa87c34, 0.38, 0.8);
  const plate = new THREE.Group();
  const cup = new THREE.SphereGeometry(0.2, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.46);
  k.add(plate, cup, iron, [side * 0.02, 0.0, 0.01], [1.08, 0.95, 1.12], [0, 0, -side * 0.35]);
  k.add(plate, cup, iron, [side * 0.075, -0.075, 0.02], [1.04, 0.85, 1.1], [0, 0, -side * 0.62]);
  k.add(plate, new THREE.TorusGeometry(0.205, 0.014, 6, 26), bronze, [side * 0.03, 0.012, 0.01], [1.08, 1.12, 1], [Math.PI / 2, side * 0.35, 0]);
  for (const a of [-0.8, 0, 0.8]) k.add(plate, new THREE.ConeGeometry(0.026, 0.13, 7), bronze, [side * 0.09, 0.19, a * 0.13], 1, [a * 0.5, 0, -side * 0.45]);
  weld(plate);
  castShadows(plate);
  g.getObjectByName(side < 0 ? "leftArm" : "rightArm")!.add(plate);

  const head = new THREE.Group();
  head.name = "head";
  head.position.set(0, 2.28, b.stoop + 0.11);
  head.scale.setScalar(b.head);
  const face = new THREE.Group();
  faceDetails(k, face, b);
  weld(face);
  head.add(castSculpture(p.head, garment), face);
  g.add(head);
  castShadows(plants);
  return g;
}

export type ZombieLimbs = { head: THREE.Object3D; arms: readonly THREE.Object3D[]; legs: readonly THREE.Object3D[] };

export function zombieLimbs(g: THREE.Object3D): ZombieLimbs {
  const part = (name: string) => g.getObjectByName(name) ?? new THREE.Object3D();
  return { head: part("head"), arms: [part("leftArm"), part("rightArm")], legs: [part("leftLeg"), part("rightLeg")] };
}

/**
 * How they walk: one leg steps, the other is dragged along, the head lolls and the hands feel their way. `w` is the
 * beat, `pace` how fast it goes (0 = swaying on the spot). Dancing, they throw their arms in the air.
 */
export function shamble(l: ZombieLimbs, w: number, pace: number, dancing = false): void {
  const step = Math.sin(w);
  const amble = dancing ? 0.55 : 0.12 + 0.36 * pace;
  l.legs[0].rotation.x = -step * amble;
  l.legs[1].rotation.x = step * amble * (dancing ? 1 : 0.62) + (dancing ? 0 : 0.05);
  l.legs[1].rotation.z = dancing ? 0 : 0.06;
  l.arms[0].rotation.set((dancing ? -1.35 : -0.08) + step * (dancing ? 0.3 : 0.1), Math.sin(w * 0.5) * 0.08, 0);
  l.arms[1].rotation.set((dancing ? -1.35 : 0.06) - step * (dancing ? 0.3 : 0.12), Math.sin(w * 0.5 + 1) * 0.1, 0);
  l.head.rotation.z = Math.sin(w * 0.5) * 0.16 + (dancing ? 0 : 0.05);
  l.head.rotation.y = Math.sin(w * 0.31) * 0.2;
}

/** Models them all now, while the game is loading, rather than when the first of each climbs out of the ground. */
export function modelZombies(coarse = 1): void {
  for (const who of [0, 1, 2] as const) zombieParts(who, coarse);
  zombieParts("giant");
}
