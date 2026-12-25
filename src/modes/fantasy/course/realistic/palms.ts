import * as THREE from "three";
import { cutoutTextureFromCanvas } from "./cutoutTexture";
import { realisticView } from "./viewState";

// ============================================================================
// Coconut palms for the Realistic look (Pirate Island, Dino Safari).
//
// A palm as it stands on a beach: one slender grey trunk that leans out from a
// swollen foot and grows back upright, ringed with the scars of fallen leaves;
// a crown of some twenty fronds, the young ones standing, the grown ones
// arching out and the old ones hanging and yellowing; a cluster of nuts under
// it. Each frond is a feather of narrow leaflets that hang from the midrib, lit
// through by the sun behind it, and its end moves in the wind.
//
// Three grown palms are modelled once and stood around the hole as instances.
// ============================================================================

export type PalmPlacement = { x: number; y: number; z: number; scale: number; rotY: number; lean: number; tint: number; /** to the top of the crown (m), where the hole's tree plan has decided it */ height?: number };
/** A palm as a ball meets it: full height and the reach of its crown (m). */
export type PalmSize = { x: number; z: number; height: number; crownRadius: number };

const VARIANTS = 3;
/** Height of the modelled palm to the top of its crown (m), before the instance's scale. */
const NATIVE_HEIGHT = [12.4, 11.2, 13.3];
const NATIVE_CROWN_RADIUS = 3.9;

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  const c = document.createElement("canvas");
  if (!c || typeof c.getContext !== "function") return null;
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  return ctx ? [c, ctx] : null;
}

let frondTexture: THREE.Texture | null | undefined;
let trunkTexture: THREE.CanvasTexture | null | undefined;

/** One frond laid along u: bare stalk, then leaflets either side of the midrib out to the tip. Alpha is the cut-out. */
function getFrondTexture(): THREE.Texture | null {
  if (frondTexture !== undefined) return frondTexture;
  const W = 1024;
  const H = 256;
  const pair = canvas2d(W, H);
  if (!pair) return (frondTexture = null);
  const [c, ctx] = pair;
  const rnd = mulberry(4711);
  ctx.clearRect(0, 0, W, H);
  const mid = H / 2;
  const greens = ["#27501a", "#2f5c1d", "#386a22", "#427526", "#4d7f2b", "#34631f"];
  const start = 118;
  const end = W - 6;
  // leaflets, the far row first so that near ones overlap them as on the frond
  for (let x = start; x < end; x += 7.5) {
    const t = (x - start) / (end - start);
    // longest a third of the way out, short at the stalk and running to nothing at the tip
    const env = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.75) * (1 - 0.35 * t);
    for (const side of [-1, 1]) {
      if (rnd() < 0.035) continue; // a leaflet torn off
      const len = (16 + env * 104) * (0.86 + rnd() * 0.2);
      // leaflets stand out from the midrib and sweep towards the tip, more so near it
      const sweep = (0.3 + t * 0.55 + (rnd() - 0.5) * 0.12) * len;
      const bx = x + (rnd() - 0.5) * 2;
      const tx = bx + sweep;
      const ty = mid + side * len;
      const w = 3.1 + rnd() * 1.4;
      const g = ctx.createLinearGradient(bx, mid, tx, ty);
      const base = greens[Math.floor(rnd() * greens.length)];
      g.addColorStop(0, base);
      g.addColorStop(0.75, base);
      // a leaflet's end dries first
      g.addColorStop(1, rnd() < 0.3 ? "#8a8a3a" : "#55802c");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx - w, mid);
      ctx.quadraticCurveTo(bx - w * 0.6 + sweep * 0.55, mid + side * len * 0.55, tx, ty);
      ctx.quadraticCurveTo(bx + w * 0.9 + sweep * 0.5, mid + side * len * 0.5, bx + w, mid);
      ctx.closePath();
      ctx.fill();
      // the fold down the middle of a leaflet catches the light
      ctx.strokeStyle = "rgba(150,190,90,0.3)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(bx, mid);
      ctx.quadraticCurveTo(bx + sweep * 0.52, mid + side * len * 0.52, tx, ty);
      ctx.stroke();
    }
  }
  // stalk and midrib: stout and pale at the trunk, a thread at the tip
  for (let x = 0; x < end; x += 2) {
    const t = x / end;
    const r = 6.2 * (1 - t) + 1.1;
    ctx.fillStyle = t < 0.1 ? "#8d8a52" : "#86984a";
    ctx.fillRect(x, mid - r, 2.5, r * 2);
  }
  // (the green carried out past the leaflets: a frond far off keeps its colour, not a darker one)
  const tex = cutoutTextureFromCanvas(c, ctx);
  tex.anisotropy = 8;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return (frondTexture = tex);
}

/** Palm bark, tiling: pale grey-brown fibre with the dark ring a fallen leaf leaves every hand's breadth. */
function getTrunkTexture(): THREE.CanvasTexture | null {
  if (trunkTexture !== undefined) return trunkTexture;
  const S = 256;
  const pair = canvas2d(S, S);
  if (!pair) return (trunkTexture = null);
  const [c, ctx] = pair;
  const rnd = mulberry(977);
  ctx.fillStyle = "#70665a";
  ctx.fillRect(0, 0, S, S);
  // upright fibres, fine and many
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const l = 5 + rnd() * 22;
    const v = Math.floor(70 + rnd() * 78);
    ctx.strokeStyle = `rgba(${v},${Math.floor(v * 0.93)},${Math.floor(v * 0.83)},0.3)`;
    ctx.lineWidth = 0.5 + rnd() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 2, y + l);
    ctx.stroke();
  }
  // leaf scars: a ring every hand's breadth, each a dark seam with a pale lip under it; a scar is
  // not drawn with a ruler: it runs nearly level, a little higher on one side, broken here and there
  const rings = 11;
  for (let r = 0; r < rings; r++) {
    const y0 = ((r + 0.5) / rings) * S + (rnd() - 0.5) * 3;
    const ph = rnd() * 6.28;
    const amp = 0.5 + rnd() * 1.1;
    for (let x = 0; x < S; x += 6) {
      if (rnd() < 0.08) continue;
      const ya = y0 + Math.sin((x / S) * Math.PI * 2 + ph) * amp + (rnd() - 0.5) * 0.9;
      const yb = y0 + Math.sin(((x + 6) / S) * Math.PI * 2 + ph) * amp + (rnd() - 0.5) * 0.9;
      ctx.strokeStyle = `rgba(38,32,26,${0.45 + rnd() * 0.35})`;
      ctx.lineWidth = 1.3 + rnd() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, ya);
      ctx.lineTo(x + 6.5, yb);
      ctx.stroke();
      ctx.strokeStyle = `rgba(150,140,122,${0.18 + rnd() * 0.2})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, ya + 2.6);
      ctx.lineTo(x + 6.5, yb + 2.6);
      ctx.stroke();
    }
  }
  // cracks down the bark
  for (let i = 0; i < 26; i++) {
    let x = rnd() * S;
    let y = rnd() * S;
    ctx.strokeStyle = `rgba(30,26,22,${0.3 + rnd() * 0.3})`;
    ctx.lineWidth = 0.7 + rnd() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rnd() - 0.5) * 3;
      y += 5 + rnd() * 9;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // weather stains
  for (let i = 0; i < 40; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const rr = 6 + rnd() * 22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
    const dark = rnd() < 0.6;
    g.addColorStop(0, dark ? "rgba(60,54,46,0.22)" : "rgba(190,184,168,0.2)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return (trunkTexture = tex);
}

type GeoParts = { pos: number[]; nor: number[]; uv: number[]; col: number[]; sway: number[]; idx: number[] };
const parts = (): GeoParts => ({ pos: [], nor: [], uv: [], col: [], sway: [], idx: [] });

function toGeometry(p: GeoParts, withSway: boolean, smooth: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p.pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(p.uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(p.col, 3));
  if (withSway) g.setAttribute("aSway", new THREE.Float32BufferAttribute(p.sway, 2));
  g.setIndex(p.idx);
  if (smooth) g.computeVertexNormals();
  else g.setAttribute("normal", new THREE.Float32BufferAttribute(p.nor, 3));
  return g;
}

/** The trunk as one tube along a line that leans out from the foot and straightens; returns where the crown sits. */
function addTrunk(p: GeoParts, height: number, bendX: number, bendZ: number, rnd: () => number): THREE.Vector3 {
  const RAD = 9;
  const SEG = 18;
  const foot = -0.7; // the foot goes into the ground, so the palm stands on a slope too
  const centre = (t: number, out: THREE.Vector3): THREE.Vector3 => {
    const k = 1.7 * t - 0.7 * t * t;
    const wob = Math.sin(t * 5.1 + bendX * 3) * 0.05 * t;
    return out.set(bendX * k + wob, foot + (height - foot) * t, bendZ * k - wob * 0.6);
  };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const base = p.pos.length / 3;
  const vRepeat = 1.0; // metres of trunk a bark tile covers
  const tone = 0.9 + rnd() * 0.16;
  for (let j = 0; j <= SEG; j++) {
    const t = j / SEG;
    centre(t, a);
    centre(Math.min(1, t + 0.01), b);
    centre(Math.max(0, t - 0.01), tan);
    tan.subVectors(b, tan).normalize();
    n1.set(1, 0, 0).addScaledVector(tan, -tan.x).normalize();
    n2.crossVectors(tan, n1).normalize();
    const y = a.y;
    // stout at the foot (the bole), slender above, a touch stouter again under the crown
    const r = 0.165 + 0.06 * (1 - t) + 0.21 * Math.exp(-Math.max(0, y) * 1.25) + 0.03 * Math.max(0, t - 0.9) * 10;
    // grey and stained at the foot, paler and browner near the crown
    const shade = tone * (0.7 + 0.3 * t);
    for (let i = 0; i <= RAD; i++) {
      const ang = (i / RAD) * Math.PI * 2;
      const cx = Math.cos(ang);
      const sx = Math.sin(ang);
      const nx = n1.x * cx + n2.x * sx;
      const ny = n1.y * cx + n2.y * sx;
      const nz = n1.z * cx + n2.z * sx;
      p.pos.push(a.x + nx * r, a.y + ny * r, a.z + nz * r);
      p.nor.push(nx, ny, nz);
      p.uv.push((i / RAD) * 2, (y - foot) / vRepeat);
      p.col.push(shade, shade * 0.985, shade * 0.95);
      p.sway.push(0, 0);
    }
  }
  for (let j = 0; j < SEG; j++) {
    for (let i = 0; i < RAD; i++) {
      const q = base + j * (RAD + 1) + i;
      p.idx.push(q, q + 1, q + RAD + 1, q + 1, q + RAD + 2, q + RAD + 1);
    }
  }
  return centre(1, new THREE.Vector3());
}

/** A lump (the fibrous head under the crown, a nut): a low-poly ball with outward normals. */
function addBall(p: GeoParts, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, col: [number, number, number]): void {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const base = p.pos.length / 3;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    p.pos.push(cx + v.x * rx, cy + v.y * ry, cz + v.z * rz);
    v.normalize();
    p.nor.push(v.x, v.y, v.z);
    p.uv.push(0.5 + v.x * 0.2, 0.5 + v.y * 0.2);
    p.col.push(col[0], col[1], col[2]);
    p.sway.push(0, 0);
    p.idx.push(base + i);
  }
  g.dispose();
}

type FrondSpec = {
  yaw: number;
  /** angle of the stalk above the horizon where it leaves the crown (rad) */
  pitch: number;
  /** how far the frond has bent down by its tip (rad) */
  droop: number;
  length: number;
  /** how the leaflet rows hang from the midrib: negative stands up in a V, positive hangs (rad) */
  hang: number;
  tone: [number, number, number];
  phase: number;
};

/** One frond: a strip three vertices wide (leaflet edge, midrib, leaflet edge) bent along its length. */
function addFrond(p: GeoParts, origin: THREE.Vector3, f: FrondSpec): void {
  const SEG = 9;
  const HALF = 0.92;
  const base = p.pos.length / 3;
  const dirH = new THREE.Vector3(Math.cos(f.yaw), 0, Math.sin(f.yaw));
  const side = new THREE.Vector3(-dirH.z, 0, dirH.x);
  const c = origin.clone();
  const tan = new THREE.Vector3();
  const up = new THREE.Vector3();
  const step = f.length / SEG;
  for (let j = 0; j <= SEG; j++) {
    const s = j / SEG;
    const pitch = f.pitch - f.droop * Math.pow(s, 1.5);
    tan.copy(dirH).multiplyScalar(Math.cos(pitch));
    tan.y = Math.sin(pitch);
    up.copy(dirH).multiplyScalar(-Math.sin(pitch));
    up.y = Math.cos(pitch);
    // leaflets hang more the farther out, and the whole feather twists a little as it goes
    const hang = f.hang + 0.3 * s;
    const twist = Math.sin(f.phase * 3.1) * 0.35 * s;
    for (const k of [-1, 0, 1]) {
      const a = k === 0 ? 0 : hang + k * twist;
      const ox = k * HALF * Math.cos(a);
      const oy = k === 0 ? 0 : -HALF * Math.sin(a);
      p.pos.push(c.x + side.x * ox + up.x * oy, c.y + up.y * oy, c.z + side.z * ox + up.z * oy);
      p.nor.push(up.x, up.y, up.z);
      p.uv.push(s, 0.5 + k * 0.5);
      p.col.push(f.tone[0], f.tone[1], f.tone[2]);
      p.sway.push(s, f.phase);
    }
    c.addScaledVector(tan, step);
  }
  for (let j = 0; j < SEG; j++) {
    const q = base + j * 3;
    p.idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4, q + 1, q + 4, q + 2, q + 2, q + 4, q + 5);
  }
}

function buildVariant(variant: number): { wood: THREE.BufferGeometry; fronds: THREE.BufferGeometry } {
  const rnd = mulberry(1300 + variant * 77);
  const wood = parts();
  const fronds = parts();
  const trunkH = NATIVE_HEIGHT[variant] - 2.6;
  const bendDir = rnd() * Math.PI * 2;
  const bend = [1.9, 0.9, 2.8][variant];
  const top = addTrunk(wood, trunkH, Math.cos(bendDir) * bend, Math.sin(bendDir) * bend, rnd);
  // the head: brown fibre and old leaf bases where the fronds leave the trunk
  addBall(wood, top.x, top.y + 0.1, top.z, 0.36, 0.5, 0.36, [0.5, 0.4, 0.27]);
  // nuts hang in a cluster under the crown, green ones and ripening ones
  const nuts = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < nuts; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 0.27 + rnd() * 0.12;
    const ripe = rnd() < 0.4;
    addBall(wood, top.x + Math.cos(a) * d, top.y - 0.28 - rnd() * 0.25, top.z + Math.sin(a) * d, 0.125, 0.15, 0.125, ripe ? [0.62, 0.47, 0.22] : [0.42, 0.52, 0.2]);
  }
  const count = 19 + variant * 2;
  const origin = new THREE.Vector3();
  for (let k = 0; k < count; k++) {
    // from the young leaves standing in the middle of the crown to the old ones hanging under it
    const age = Math.pow((k + 0.5) / count, 0.9);
    const yaw = k * 2.39996 + rnd() * 0.3;
    const pitch = 1.3 - age * 1.75 + (rnd() - 0.5) * 0.16;
    // (an old frond hangs straight down beside the trunk; it does not curl back under itself)
    const droop = Math.min(0.75 + age * 0.95 + (rnd() - 0.5) * 0.2, pitch + 1.42);
    const length = (3.5 + 1.9 * Math.sin(Math.PI * Math.min(1, age * 0.85 + 0.1))) * (0.92 + rnd() * 0.16);
    const hang = -0.5 + age * 1.15;
    const old = age > 0.86 ? (age - 0.86) / 0.14 : 0;
    const light = 0.9 + rnd() * 0.2;
    // young leaves are a yellower green; the last ones under the crown are drying to straw
    const tone: [number, number, number] = [light * (1.02 + 0.18 * (1 - age) + old * 0.75), light * (1 - old * 0.12), light * (0.9 - old * 0.45)];
    origin.set(top.x + Math.cos(yaw) * 0.14, top.y + 0.32 - age * 0.3, top.z + Math.sin(yaw) * 0.14);
    addFrond(fronds, origin, { yaw, pitch, droop, length, hang, tone, phase: rnd() * 6.28 });
  }
  return { wood: toGeometry(wood, false, false), fronds: toGeometry(fronds, true, true) };
}

export type RealisticPalms = {
  group: THREE.Group;
  /** Each palm as a ball meets it. */
  sizes: PalmSize[];
  update(t: number): void;
  dispose(): void;
};

/** Stands a coconut palm at each placement. */
export function buildRealisticPalms(placements: PalmPlacement[]): RealisticPalms {
  const group = new THREE.Group();
  group.name = "realistic-palms";
  const sizes: PalmSize[] = [];
  const uniforms = { uTime: { value: 0 }, uWind: { value: new THREE.Vector3(0.8, 0.6, 0.5) } };
  const bark = getTrunkTexture();
  const frondTex = getFrondTexture();
  const woodMat = new THREE.MeshStandardMaterial({ map: bark ?? undefined, bumpMap: bark ?? undefined, bumpScale: 1.4, roughness: 0.93, metalness: 0, vertexColors: true });
  const frondMat = new THREE.MeshStandardMaterial({
    map: frondTex ?? undefined,
    color: frondTex ? 0xd4e0c4 : 0x3d6b24,
    alphaTest: frondTex ? 0.3 : 0,
    alphaToCoverage: !!frondTex,
    side: THREE.DoubleSide,
    roughness: 0.52,
    metalness: 0,
    vertexColors: true,
  });
  frondMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aSway;\nuniform float uTime;\nuniform vec3 uWind;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        {
          #ifdef USE_INSTANCING
            float palmPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23 + aSway.y;
          #else
            float palmPhase = aSway.y;
          #endif
          // a frond is held at the trunk and free at its end: the end nods and is pushed downwind in gusts
          float free = aSway.x * aSway.x * (0.35 + uWind.z);
          transformed.y += sin(uTime * 1.35 + palmPhase) * 0.13 * free;
          transformed.xz += uWind.xy * ((sin(uTime * 0.8 + palmPhase * 1.3) * 0.5 + 0.5) * 0.2 * free);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      {
        // a leaflet is thin: with the sun behind it, it glows yellow-green; and inside the crown the
        // light that the leaves above scatter and let through reaches it too
        float palmBack = saturate(dot(-normal, directionalLights[0].direction));
        reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.82, 1.0, 0.3) * (RECIPROCAL_PI * 0.5 * palmBack);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.72, 1.0, 0.42) * (RECIPROCAL_PI * 0.05);
      }
      #endif`,
    );
  };
  frondMat.customProgramCacheKey = () => "realistic-palm-frond-v1";

  const geos: THREE.BufferGeometry[] = [];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let v = 0; v < VARIANTS; v++) {
    const mine = placements.filter((_, i) => i % VARIANTS === v);
    if (mine.length === 0) continue;
    const { wood, fronds } = buildVariant(v);
    geos.push(wood, fronds);
    const woodInst = new THREE.InstancedMesh(wood, woodMat, mine.length);
    const frondInst = new THREE.InstancedMesh(fronds, frondMat, mine.length);
    for (let i = 0; i < mine.length; i++) {
      const p = mine[i];
      // from a young palm of eight metres to an old one of sixteen
      const scale = p.height ? p.height / NATIVE_HEIGHT[v] : 0.68 + Math.min(1, Math.max(0, (p.scale - 0.8) / 1.1)) * 0.42 + p.tint * 0.14;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.lean * 0.6, p.rotY, p.lean * 0.4, "YXZ");
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      woodInst.setMatrixAt(i, dummy.matrix);
      frondInst.setMatrixAt(i, dummy.matrix);
      const l = 0.88 + p.tint * 0.24;
      color.setRGB(l * (0.96 + (1 - p.tint) * 0.1), l, l * 0.94);
      frondInst.setColorAt(i, color);
      color.setRGB(0.92 + p.tint * 0.16, 0.92 + p.tint * 0.16, 0.92 + p.tint * 0.16);
      woodInst.setColorAt(i, color);
      sizes.push({ x: p.x, z: p.z, height: NATIVE_HEIGHT[v] * scale, crownRadius: NATIVE_CROWN_RADIUS * scale });
    }
    for (const m of [woodInst, frondInst]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      group.add(m);
    }
  }
  return {
    group,
    sizes,
    update(t: number): void {
      uniforms.uTime.value = t;
      uniforms.uWind.value.set(realisticView.windDir.x, realisticView.windDir.y, realisticView.wind);
    },
    dispose(): void {
      for (const g of geos) g.dispose();
      woodMat.dispose();
      frondMat.dispose();
    },
  };
}
