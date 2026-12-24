import * as THREE from "three";

type Pattern = "solid" | "pinto" | "leopard" | "blanket" | "dapple" | "dun";
type Pony = {
  name: string;
  breed: string;
  coat: number;
  hair: number;
  highlight: number;
  pattern: Pattern;
  height: number;
  width: number;
  length: number;
  mane: number;
  blaze: number;
  socks: number;
  muzzle: number;
};

// One common rig. Width and length are relative to the original silhouette.
export const herd = {
  sol: {
    name: "Sol",
    breed: "Haflinger",
    coat: 0xc96932,
    hair: 0xffd18b,
    highlight: 0xfff1c5,
    pattern: "solid",
    height: 1.72,
    width: 1,
    length: 1,
    mane: 1,
    blaze: 0.13,
    socks: 0.82,
    muzzle: 0xf7b19a,
  },
  havre: {
    name: "Havre",
    breed: "Shetlandsponny",
    coat: 0xe9aa4d,
    hair: 0xffedbf,
    highlight: 0xfff9eb,
    pattern: "solid",
    height: 1.44,
    width: 1.17,
    length: 1.08,
    mane: 1.22,
    blaze: 0.055,
    socks: 0.53,
    muzzle: 0xa17465,
  },
  sno: {
    name: "Snö",
    breed: "Welshponny",
    coat: 0xf2eee6,
    hair: 0xc5c9d3,
    highlight: 0xfffaf0,
    pattern: "solid",
    height: 1.78,
    width: 0.91,
    length: 0.99,
    mane: 1.04,
    blaze: 0.18,
    socks: 0.72,
    muzzle: 0xf5b2a5,
  },
  silver: {
    name: "Silver",
    breed: "Connemara",
    coat: 0x878d99,
    hair: 0x33394c,
    highlight: 0xb8bdcb,
    pattern: "dapple",
    height: 1.86,
    width: 0.94,
    length: 1.02,
    mane: 0.82,
    blaze: 0.085,
    socks: 0.48,
    muzzle: 0x5d5663,
  },
  fjord: {
    name: "Fjäll",
    breed: "Fjordhäst",
    coat: 0xd9b57e,
    hair: 0x362b26,
    highlight: 0xffedc4,
    pattern: "dun",
    height: 1.83,
    width: 1.1,
    length: 1.04,
    mane: 0.48,
    blaze: 0,
    socks: 0,
    muzzle: 0x64504c,
  },
  natt: {
    name: "Natt",
    breed: "Frieser",
    coat: 0x33303c,
    hair: 0x16131e,
    highlight: 0x534659,
    pattern: "solid",
    height: 1.97,
    width: 0.95,
    length: 0.97,
    mane: 1.28,
    blaze: 0,
    socks: 0,
    muzzle: 0x48404a,
  },
  kanel: {
    name: "Kanel",
    breed: "Islandshäst",
    coat: 0x934020,
    hair: 0x371e21,
    highlight: 0x9e5431,
    pattern: "solid",
    height: 1.69,
    width: 1.08,
    length: 1.04,
    mane: 1.19,
    blaze: 0.18,
    socks: 0.94,
    muzzle: 0x80544a,
  },
  domino: {
    name: "Domino",
    breed: "Tinker",
    coat: 0x302c37,
    hair: 0x2d2332,
    highlight: 0xfdf4e6,
    pattern: "pinto",
    height: 1.79,
    width: 1.17,
    length: 1.09,
    mane: 1.2,
    blaze: 0.22,
    socks: 1.36,
    muzzle: 0xe9a29e,
  },
  prick: {
    name: "Pricken",
    breed: "Knabstrupper",
    coat: 0xfff5e1,
    hair: 0x4f3027,
    highlight: 0xb79072,
    pattern: "leopard",
    height: 1.76,
    width: 0.98,
    length: 1,
    mane: 0.76,
    blaze: 0.085,
    socks: 0.81,
    muzzle: 0xc5847d,
  },
  kola: {
    name: "Kola",
    breed: "Appaloosa",
    coat: 0xb45b35,
    hair: 0x522921,
    highlight: 0xf9cd87,
    pattern: "blanket",
    height: 1.74,
    width: 1.03,
    length: 1.05,
    mane: 0.9,
    blaze: 0.045,
    socks: 0.67,
    muzzle: 0xa0695a,
  },
  // The horses found for the stable (core/collection.ts, the same ids): they are not in the paddock
  // from the start and are not chosen from; a found one walks in and stays.
  karamell: {
    name: "Karamell",
    breed: "Black Forest",
    coat: 0x5c3823,
    hair: 0xf0d9a0,
    highlight: 0xfff4d6,
    pattern: "solid",
    height: 1.74,
    width: 1.04,
    length: 1.02,
    mane: 1.15,
    blaze: 0.1,
    socks: 0.6,
    muzzle: 0x8a6258,
  },
  pussel: {
    name: "Pussel",
    breed: "Paint",
    coat: 0xb5652d,
    hair: 0xfff1d9,
    highlight: 0x9a5226,
    pattern: "pinto",
    height: 1.7,
    width: 1.1,
    length: 1.05,
    mane: 1.1,
    blaze: 0.2,
    socks: 1.2,
    muzzle: 0xe9a29e,
  },
  blixten: {
    name: "Blixten",
    breed: "Lusitano",
    coat: 0x3d3d47,
    hair: 0xf2f2f2,
    highlight: 0xffffff,
    pattern: "solid",
    height: 1.9,
    width: 0.94,
    length: 0.98,
    mane: 1.2,
    blaze: 0.2,
    socks: 0.5,
    muzzle: 0x55505c,
  },
  hallon: {
    name: "Hallon",
    breed: "Sagoponny",
    coat: 0xd9828a,
    hair: 0xfff0f0,
    highlight: 0xffd0d8,
    pattern: "dapple",
    height: 1.5,
    width: 1.14,
    length: 1.06,
    mane: 1.25,
    blaze: 0.06,
    socks: 0.5,
    muzzle: 0xf2b2b0,
  },
  dimma: {
    name: "Dimma",
    breed: "Nordsvensk",
    coat: 0x6f88ad,
    hair: 0xe2ebf7,
    highlight: 0xffffff,
    pattern: "dapple",
    height: 1.8,
    width: 0.96,
    length: 1,
    mane: 1,
    blaze: 0,
    socks: 0.3,
    muzzle: 0x55627a,
  },
  honung: {
    name: "Honung",
    breed: "Appaloosa",
    coat: 0xe2a233,
    hair: 0x6b3d1a,
    highlight: 0x9a6a30,
    pattern: "blanket",
    height: 1.72,
    width: 1.05,
    length: 1.03,
    mane: 0.9,
    blaze: 0.1,
    socks: 0.6,
    muzzle: 0xa0695a,
  },
  hassel: {
    name: "Hassel",
    breed: "Knabstrupper",
    coat: 0xcfa67a,
    hair: 0x4f3027,
    highlight: 0x8a6248,
    pattern: "leopard",
    height: 1.66,
    width: 1.08,
    length: 1.04,
    mane: 0.8,
    blaze: 0.06,
    socks: 0.4,
    muzzle: 0x9a7468,
  },
  tindra: {
    name: "Tindra",
    breed: "Sagohäst",
    coat: 0x3b3470,
    hair: 0xcfd6ec,
    highlight: 0xffffff,
    pattern: "dapple",
    height: 1.86,
    width: 0.95,
    length: 0.98,
    mane: 1.28,
    blaze: 0.1,
    socks: 0,
    muzzle: 0x4a4480,
  },
} as const satisfies Record<string, Pony>;
export type PonyChoice = keyof typeof herd;
/** The stable's horses, in the order they are found. */
export const stablePonyIds: readonly PonyChoice[] = ["karamell", "pussel", "blixten", "hallon", "dimma", "honung", "hassel", "tindra"];
/** The ponies that are in the paddock from the start and can be chosen. */
export const ponyIds = (Object.keys(herd) as PonyChoice[]).filter((id) => !stablePonyIds.includes(id));

// Sol's mesh uses centimetre bind coordinates with Z up. Paint once in
// that frame so stockings, patches and fleece follow the skinned surface.
const cache = new WeakMap<
  THREE.BufferGeometry,
  Map<PonyChoice, THREE.BufferGeometry>
>();
export function dress(mesh: THREE.Mesh, id: PonyChoice) {
  if (Array.isArray(mesh.material)) return;
  const part = mesh.material.name;
  if (id === "sol" || part === "Sol_Eyes") return;
  const src = mesh.geometry;
  let versions = cache.get(src);
  if (!versions) {
    versions = new Map();
    cache.set(src, versions);
  }
  const ready = versions.get(id);
  if (ready) {
    mesh.geometry = ready;
    return;
  }
  const spec: Pony = herd[id];
  const geom = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(src.attributes))
    geom.setAttribute(name, attr);
  geom.setIndex(src.index);
  geom.morphAttributes = src.morphAttributes;
  geom.morphTargetsRelative = src.morphTargetsRelative;
  const pos = src.attributes.position,
    old = src.attributes.color;
  const paint = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const hair = part === "Sol_Flax";
  const shape = hair ? pos.clone() : null;
  const coat = new THREE.Color(spec.coat),
    mane = new THREE.Color(spec.hair),
    bright = new THREE.Color(spec.highlight);
  const cream = new THREE.Color(0xfff7e9),
    dark = new THREE.Color(0x483130),
    muzzle = new THREE.Color(spec.muzzle);
  const c = new THREE.Color();
  const smooth = THREE.MathUtils.smoothstep;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 100,
      y = pos.getZ(i) * 100,
      z = -pos.getY(i) * 100;
    const red = old.getX(i);
    if (shape) {
      // Every flowing lock is built from 20 rings, with its root pinned.
      const lock = Math.floor(i / 200),
        t = (i % 200) / 199;
      if (red < 0.16) {
        c.fromBufferAttribute(old, i);
      } else {
        const streak = 0.5 + 0.5 * Math.sin(lock * 12.3 + lock * 0.93);
        c.copy(mane).lerp(
          bright,
          spec.pattern === "dun" || spec.pattern === "pinto"
            ? Number(streak > 0.52)
            : 0.08 + 0.68 * streak,
        );
        c.multiplyScalar(0.48 + 0.58 * red + 0.12 * t);
        if (z < 0) {
          shape.setX(i, pos.getX(i) * (1 + (spec.mane - 1) * t));
        } else if (z < 2.75 && y < 4.7) {
          const root = 4.46 - 0.47 * (2.57 - z);
          const weight = smooth(t, 0, 0.7) * smooth(2.75 - z, 0, 0.35);
          shape.setZ(i, (y + (y - root) * (spec.mane - 1) * weight) * 0.01);
          shape.setX(i, pos.getX(i) * (1 + (spec.mane - 1) * weight * 0.55));
        }
      }
    } else if (part === "Sol_Velvet") {
      c.fromBufferAttribute(old, i);
      if (red > 0.25) c.copy(muzzle).multiplyScalar(red > 0.65 ? 1 : 0.53);
    } else {
      const pattern = spec.pattern;
      const flank = 1 - smooth(z, 1.8, 2.7);
      const wave =
        Math.sin(3 * y + 1.3 * x) +
        0.55 * Math.cos(4 * z - 1.6 * y) +
        0.35 * Math.cos(6 * x + z);
      c.copy(coat);
      if (pattern === "pinto") {
        c.lerp(
          cream,
          smooth(Math.sin(z * 3.25 + x * 1.6) + 0.64 * wave, -0.15, 0.12) *
            flank,
        );
      } else if (
        pattern === "leopard" ||
        pattern === "blanket" ||
        pattern === "dapple"
      ) {
        const mask =
          pattern === "blanket"
            ? 1 - smooth(z + 0.18 * wave, -0.78, -0.32)
            : flank;
        if (pattern === "blanket") c.lerp(cream, mask);
        const u =
          (z +
            0.16 * Math.sin(y * 5) +
            x * (0.2 + 0.82 * smooth(Math.abs(z), 1.1, 1.8))) *
          1.78;
        const v = (y + 0.17 * Math.sin(z * 4) + x * 0.46) * 1.94;
        const r = Math.hypot(u - Math.round(u), v - Math.round(v));
        const spot = 1 - smooth(r, 0.125, 0.29);
        if (pattern === "dapple") c.lerp(cream, mask * spot * 0.46);
        else c.lerp(dark, mask * spot);
      } else if (pattern === "dun") {
        c.lerp(dark, 0.8 * (1 - smooth(y, 0.42, 1.45)));
        c.lerp(
          dark,
          (1 - smooth(Math.abs(x), 0.045, 0.16)) * smooth(y, 3.1, 3.45) * flank,
        );
      }
      const blaze = spec.blaze * (1 + 0.28 * Math.cos((y - 4.3) * 8));
      if (blaze > 0)
        c.lerp(
          cream,
          (1 - smooth(Math.abs(x), blaze * 0.68, blaze)) *
            smooth(z, 2.76, 2.93),
        );
      c.lerp(
        cream,
        1 -
          smooth(
            y,
            spec.socks + 0.06 * wave - 0.08,
            spec.socks + 0.06 * wave + 0.04,
          ),
      );
      c.lerp(muzzle, smooth(z, 3.01, 3.23) * (1 - smooth(y, 3.62, 3.84)));
      c.multiplyScalar(
        (0.76 + 0.24 * smooth(y, 1.4, 3.5) + 0.045 * Math.sin(z * 5)) *
          (part === "Sol_Fleece" ? 0.9 + 0.12 * (i % 3) : 1),
      );
      if (y < 0.24) c.fromBufferAttribute(old, i);
    }
    paint.setXYZ(i, c.r, c.g, c.b);
  }
  geom.setAttribute("color", paint);
  if (shape) {
    geom.setAttribute("position", shape);
    geom.computeVertexNormals();
  }
  versions.set(id, geom);
  mesh.geometry = geom;
}
