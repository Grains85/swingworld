// The garden's cast, used by every game that plays in it: the sleepwalking zombies and their hats, the garden's
// friends, the bombs and the eleven bosses. All of them are modelled here. Everyone faces +z (the player).
import * as THREE from "three";
import { castShadows, Kit, weld } from "../../shared/figureKit";
import { createContactShadow } from "../../arena/proArenaAssets";
import type { BossKind, HatKind } from "./levels";

const SKIN = 0x9adcc2;
const SKIN_DARK = 0x74bfa6;

// ---------------------------------------------------------------------------------------------- hats

/** A hat for an ordinary zombie; it sits on the head's top (y 0 = the crown's brim). */
export function buildHat(kind: HatKind | "nightcap" | "flowerpot" | "birdhouse"): THREE.Group {
  const k = new Kit();
  const g = new THREE.Group();
  const disc = (r: number, h: number, m: THREE.Material, y = 0) => k.tube(g, r, r, h, m, [0, y, 0]);
  switch (kind) {
    case "nightcap":
      // the cap he went to bed in, its tip hanging over one ear
      k.tube(g, 0.4, 0.42, 0.16, k.mat(0xfff4de, 1), [0, 0, 0]);
      k.add(g, new THREE.ConeGeometry(0.38, 0.6, 16), k.mat(0x6a78d8, 0.95), [0.06, 0.34, 0], 1, [0, 0, -0.35]);
      k.add(g, new THREE.ConeGeometry(0.2, 0.62, 12), k.mat(0x6a78d8, 0.95), [0.42, 0.42, 0], 1, [0, 0, -1.9]);
      k.ball(g, 0.12, k.mat(0xfff4de, 1), [0.72, 0.28, 0]);
      break;
    case "flowerpot":
      // a flowerpot, upside down, with the daisy still in it
      k.tube(g, 0.26, 0.4, 0.5, k.mat(0xc8643a, 0.8), [0, 0.22, 0]);
      k.tube(g, 0.45, 0.45, 0.15, k.mat(0xb4552e, 0.8), [0, -0.04, 0]);
      k.tube(g, 0.03, 0.03, 0.4, k.mat(0x4a9c38), [0.03, 0.64, 0], [0, 0, -0.12], 6);
      for (let i = 0; i < 7; i++) k.ball(g, 0.1, k.mat(0xffffff, 0.7), [0.06 + Math.cos((i / 7) * 6.28) * 0.15, 0.88 + Math.sin((i / 7) * 6.28) * 0.15, 0.02], [1, 1, 0.5]);
      k.ball(g, 0.1, k.mat(0xffc928, 0.6), [0.06, 0.88, 0.06], [1, 1, 0.6]);
      break;
    case "birdhouse":
      // a birdhouse, and somebody lives in it
      k.box(g, 0.62, 0.52, 0.56, k.mat(0x4a90c8, 0.75), [0, 0.2, 0]);
      for (const s of [-1, 1]) k.box(g, 0.58, 0.08, 0.76, k.mat(0xd8473f, 0.7), [s * 0.2, 0.6, 0], [0, 0, -s * 0.7]);
      k.tube(g, 0.14, 0.14, 0.04, k.mat(0x2a1d14, 0.9), [0, 0.24, 0.29], [Math.PI / 2, 0, 0]);
      k.ball(g, 0.1, k.mat(0xffd23f, 0.7), [0, 0.23, 0.31]);
      k.add(g, new THREE.ConeGeometry(0.04, 0.1, 6), k.mat(0xff7a1a), [0, 0.22, 0.42], 1, [Math.PI / 2, 0, 0]);
      k.tube(g, 0.02, 0.02, 0.2, k.mat(0x7a5632), [0, 0.06, 0.36], [Math.PI / 2, 0, 0], 6);
      break;
    case "cap": {
      // a flat golf cap in checks
      k.ball(g, 0.42, k.mat(0xd8473f, 0.8), [0, 0.02, -0.02], [1.02, 0.5, 1.06]);
      k.box(g, 0.46, 0.05, 0.34, k.mat(0xb8332d, 0.8), [0, 0.02, 0.44], [0.16, 0, 0]);
      k.ball(g, 0.06, k.mat(0xfff2d8), [0, 0.23, -0.02]);
      break;
    }
    case "sunhat":
      disc(0.68, 0.05, k.mat(0xf2d58a, 0.9));
      k.ball(g, 0.36, k.mat(0xf2d58a, 0.9), [0, 0.02, 0], [1, 0.85, 1]);
      k.tube(g, 0.375, 0.385, 0.1, k.mat(0xff5a7a), [0, 0.08, 0]);
      for (const s of [-1, 1]) k.box(g, 0.24, 0.15, 0.05, k.mat(0x15151c, 0.15), [s * 0.16, -0.26, 0.47]);
      k.box(g, 0.5, 0.035, 0.05, k.mat(0x15151c, 0.3), [0, -0.21, 0.46]);
      break;
    case "straw":
      disc(0.62, 0.05, k.mat(0xd8a63c, 1));
      k.tube(g, 0.2, 0.36, 0.42, k.mat(0xe0b24a, 1), [0, 0.2, 0]);
      k.tube(g, 0.34, 0.38, 0.09, k.mat(0x8c3a1e), [0, 0.06, 0]);
      for (let i = 0; i < 6; i++) k.box(g, 0.04, 0.26, 0.04, k.mat(0xf0c860, 1), [Math.cos(i) * 0.38, -0.12, Math.sin(i) * 0.3 - 0.1], [0.2, i, 0.3]);
      break;
    case "witch":
      disc(0.66, 0.05, k.mat(0x2b1c4a, 0.85));
      k.add(g, new THREE.ConeGeometry(0.36, 0.72, 16), k.mat(0x35225c, 0.85), [0, 0.36, 0]);
      k.add(g, new THREE.ConeGeometry(0.14, 0.4, 12), k.mat(0x35225c, 0.85), [0.12, 0.76, 0], 1, [0, 0, -0.8]);
      k.tube(g, 0.33, 0.37, 0.12, k.mat(0xff7a1a, 0.6, 0, 0.25), [0, 0.08, 0]);
      break;
    case "beanie":
      k.ball(g, 0.42, k.mat(0xc92f3c, 1), [0, 0, 0], [1, 0.95, 1]);
      k.tube(g, 0.43, 0.43, 0.17, k.mat(0xf4f6fa, 1), [0, 0, 0]);
      k.ball(g, 0.13, k.mat(0xffffff, 1), [0, 0.47, 0]);
      k.tube(g, 0.32, 0.34, 0.17, k.mat(0xc92f3c, 1), [0, -0.72, 0]);
      k.box(g, 0.16, 0.44, 0.08, k.mat(0xf4f6fa, 1), [0.16, -0.94, 0.3], [0, 0, 0.12]);
      break;
    case "flowers":
      k.add(g, new THREE.TorusGeometry(0.38, 0.05, 8, 24), k.mat(0x4a9c38), [0, 0.02, 0], 1, [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        k.ball(g, 0.115, k.mat([0xff7ab0, 0xffffff, 0xffd23f][i % 3], 0.7), [Math.cos(a) * 0.4, 0.05, Math.sin(a) * 0.4], [1, 0.7, 1]);
      }
      break;
    case "rainhat":
      k.ball(g, 0.42, k.mat(0xffc81e, 0.3), [0, -0.02, 0], [1, 0.82, 1]);
      k.tube(g, 0.42, 0.66, 0.12, k.mat(0xffc81e, 0.3), [0, 0, -0.06], [-0.1, 0, 0]);
      break;
    case "space": {
      const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.28, roughness: 0.05, clearcoat: 1, depthWrite: false });
      k.ball(g, 0.6, glass, [0, -0.3, 0.06]).renderOrder = 2;
      k.add(g, new THREE.TorusGeometry(0.42, 0.09, 10, 24), k.mat(0xe8ecf4, 0.35, 0.3), [0, -0.76, 0.04], 1, [Math.PI / 2, 0, 0]);
      k.tube(g, 0.02, 0.02, 0.3, k.mat(0xb8c0d0, 0.3, 0.7), [0.3, 0.32, 0]);
      k.ball(g, 0.07, k.mat(0xff4a4a, 0.4, 0, 1.2), [0.3, 0.48, 0]);
      break;
    }
    case "horns":
      k.ball(g, 0.42, k.mat(0x8c929c, 0.35, 0.8), [0, -0.02, 0], [1, 0.9, 1]);
      k.tube(g, 0.43, 0.43, 0.1, k.mat(0xc79a3a, 0.35, 0.8), [0, 0, 0]);
      for (const s of [-1, 1]) {
        k.tube(g, 0.08, 0.13, 0.3, k.mat(0xf2e8cf, 0.5), [s * 0.5, 0.12, 0], [0, 0, -s * 1.1]);
        k.add(g, new THREE.ConeGeometry(0.08, 0.34, 10), k.mat(0xf2e8cf, 0.5), [s * 0.67, 0.32, 0], 1, [0, 0, -s * 0.15]);
      }
      break;
    case "party":
      k.add(g, new THREE.ConeGeometry(0.31, 0.78, 18), k.mat(0xff4f9a, 0.5), [0, 0.36, 0]);
      k.tube(g, 0.2, 0.245, 0.11, k.mat(0xffd23f, 0.5), [0, 0.27, 0]);
      k.tube(g, 0.1, 0.145, 0.1, k.mat(0x38d0ff, 0.5), [0, 0.52, 0]);
      k.ball(g, 0.1, k.mat(0xffffff, 0.9), [0, 0.77, 0]);
      break;
  }
  weld(g);
  return g;
}

// ---------------------------------------------------------------------------------------------- zombies

/**
 * An ordinary zombie: a sleepwalker in striped pyjamas and fluffy slippers, arms straight out and eyes half shut.
 * Its parts are named (head, hat, leftArm, rightArm) for whoever makes it walk. About 2.6 m tall.
 */
export function buildZombie(hat: Parameters<typeof buildHat>[0], pyjamas: number, variant = 0): THREE.Group {
  const k = new Kit();
  const g = new THREE.Group();
  const cloth = k.mat(pyjamas, 0.85);
  const stripe = k.mat(new THREE.Color(pyjamas).lerp(new THREE.Color(0xffffff), 0.68).getHex(), 0.85);
  const skin = k.mat(SKIN, 0.6);
  const dark = k.mat(SKIN_DARK, 0.65);
  g.add(createContactShadow(0.74, 0.52));

  // the slippers, and the pyjama legs that are a little too long
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) k.tube(g, 0.2 - i * 0.006, 0.205, 0.17, i % 2 ? stripe : cloth, [s * 0.22, 0.66 - i * 0.17, 0]);
    k.ball(g, 0.2, k.mat(0xff9ab8, 1), [s * 0.22, 0.13, 0.1], [0.95, 0.65, 1.5]);
    for (const e of [-1, 1]) k.ball(g, 0.06, k.mat(0xffc4d6, 1), [s * 0.22 + e * 0.08, 0.3, 0.16], [0.7, 1.9, 0.6]);
  }
  // a round tummy in stripes
  const rings: [number, number, number][] = [[0.36, 0.42, 0.8], [0.42, 0.45, 0.97], [0.45, 0.45, 1.14], [0.45, 0.42, 1.31], [0.42, 0.35, 1.48], [0.35, 0.24, 1.65]];
  rings.forEach(([low, high, y], i) => k.tube(g, high, low, 0.172, i % 2 ? stripe : cloth, [0, y, 0.02], [0, 0, 0], 20));
  for (let i = 0; i < 3; i++) k.ball(g, 0.05, k.mat(0xfff6dc, 0.4), [0, 1.46 - i * 0.22, 0.46 - (i === 0 ? 0.03 : 0)], [1, 1, 0.6]);
  k.add(g, new THREE.TorusGeometry(0.24, 0.07, 8, 18), stripe, [0, 1.74, 0.03], 1, [Math.PI / 2, 0, 0]);
  weld(g);

  for (const [name, s] of [["leftArm", -1], ["rightArm", 1]] as const) {
    const arm = new THREE.Group();
    arm.name = name;
    arm.position.set(s * 0.44, 1.56, 0.05);
    k.ball(arm, 0.15, cloth, [0, 0, 0]);
    for (let i = 0; i < 4; i++) k.tube(arm, 0.125 + i * 0.012, 0.12 + i * 0.012, 0.17, i % 2 ? cloth : stripe, [0, 0, 0.14 + i * 0.165], [Math.PI / 2, 0, 0]);
    k.ball(arm, 0.13, skin, [0, -0.02, 0.8], [1, 0.75, 1.2]);
    for (const f of [-1, 0, 1]) k.ball(arm, 0.05, skin, [f * 0.08, -0.05, 0.94], [0.8, 0.8, 1.5]);
    weld(arm);
    g.add(arm);
  }

  const head = new THREE.Group();
  head.name = "head";
  head.position.set(0, 2.12, 0.06);
  k.ball(head, 0.44, skin, [0, 0, 0], [1.08, 0.98, 0.98]);
  for (const s of [-1, 1]) {
    k.ball(head, 0.11, dark, [s * 0.47, -0.02, 0], [0.5, 1.1, 0.8]);
    k.ball(head, 0.09, k.mat(0xff9f9a, 0.8), [s * 0.3, -0.14, 0.33], [1, 0.65, 0.4]);
    // big sleepy eyes, the lids halfway down
    k.ball(head, 0.15, k.mat(0xffffff, 0.2), [s * 0.17, 0.07, 0.35]);
    k.ball(head, 0.065, k.mat(0x20182a, 0.2), [s * 0.15 + (variant % 2 ? 0.03 : 0), 0.02, 0.48]);
    k.add(head, new THREE.SphereGeometry(0.162, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, [s * 0.17, 0.085, 0.35], 1, [0.25, 0, s * (variant % 2 ? 0.12 : -0.1)]);
  }
  k.ball(head, 0.07, dark, [0, -0.06, 0.45], [1.1, 0.8, 0.8]);
  k.ball(head, 0.13, k.mat(0x3a1f33, 0.8), [0.02, -0.24, 0.36], [1.1, variant % 2 ? 0.85 : 0.5, 0.5]); // yawning
  k.box(head, 0.08, 0.07, 0.05, k.mat(0xfffbe8, 0.3), [0.0, -0.19, 0.43]);
  weld(head);
  const top = buildHat(hat);
  top.name = "hat";
  top.position.set(0.02, 0.3, 0);
  top.rotation.z = variant % 2 ? -0.12 : 0.1;
  head.add(top);
  g.add(head);
  castShadows(g);
  return g;
}


// ---------------------------------------------------------------------------------------------- the garden's friends

export type FriendKind = "sunflower" | "can" | "hedgehog";

/** Those who hold the garden. `head`: the part that nods. They look at the player; the can's spout points the other way, down the lawn. */
export function buildFriend(kind: FriendKind): { group: THREE.Group; head: THREE.Object3D } {
  const k = new Kit();
  const g = new THREE.Group();
  const head = new THREE.Group();
  g.add(createContactShadow(0.72, 0.45));
  if (kind === "sunflower") {
    // a cool one: sunglasses, a blue pot with white dots, and leaves on the hips
    const green = k.mat(0x3fae3a, 0.5);
    k.tube(g, 0.56, 0.4, 0.52, k.mat(0x3f7fd0, 0.35), [0, 0.26, 0], [0, 0, 0], 24);
    k.add(g, new THREE.TorusGeometry(0.55, 0.07, 10, 26), k.mat(0x2f66b4, 0.35), [0, 0.5, 0], 1, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 9; i++) k.ball(g, 0.055, k.mat(0xffffff, 0.4), [Math.cos(i * 0.7) * 0.5, 0.28 + (i % 2) * 0.1 - 0.05, Math.sin(i * 0.7) * 0.5]);
    k.tube(g, 0.5, 0.5, 0.05, k.mat(0x4a2f1a, 1), [0, 0.5, 0]);
    k.tube(g, 0.1, 0.13, 1.1, green, [0, 1.02, 0]);
    for (const s of [-1, 1]) {
      k.tube(g, 0.05, 0.06, 0.5, green, [s * 0.26, 1.06, 0.04], [0, 0, s * 0.9], 8);
      k.ball(g, 0.22, green, [s * 0.46, 0.9, 0.1], [1.2, 0.3, 0.8], [0, 0, s * 0.7]);
    }
    head.position.set(0, 1.86, 0);
    for (const [n, r, len, tone, z] of [[15, 0.74, 1.6, 0xffb21e, -0.06], [15, 0.62, 1.35, 0xffd84a, 0.03]] as const) {
      for (let i = 0; i < n; i++) {
        const a = ((i + (z > 0 ? 0.5 : 0)) / n) * Math.PI * 2;
        k.ball(head, 0.2, k.mat(tone, 0.45), [Math.cos(a) * r, Math.sin(a) * r, z], [0.62, len, 0.3], [0, 0, a - Math.PI / 2]);
      }
    }
    k.ball(head, 0.56, k.mat(0x8a4e22, 0.7), [0, 0, 0.02], [1, 1, 0.5]);
    for (const s of [-1, 1]) {
      k.ball(head, 0.2, k.mat(0x14161e, 0.08, 0.3), [s * 0.22, 0.12, 0.27], [1.05, 0.8, 0.35]);
      k.ball(head, 0.05, k.mat(0xffffff, 0.2, 0, 0.5), [s * 0.22 - 0.07, 0.17, 0.345], [1.4, 0.6, 0.3], [0, 0, 0.6]);
    }
    k.box(head, 0.2, 0.05, 0.05, k.mat(0x14161e, 0.08, 0.3), [0, 0.17, 0.3]);
    k.add(head, new THREE.TorusGeometry(0.2, 0.03, 8, 16, Math.PI), k.mat(0x3a1d0c), [0.03, -0.1, 0.27], 1, [0, 0, Math.PI + 0.15]);
  } else if (kind === "can") {
    // the watering can: enamel, a big smile, and flowers where the water goes in
    const enamel = k.mat(0x2fb7a8, 0.25, 0.15);
    const rim = k.mat(0xf6f1df, 0.4);
    k.tube(g, 0.5, 0.58, 0.95, enamel, [0, 0.56, 0], [0, 0, 0], 28);
    k.tube(g, 0.6, 0.6, 0.08, rim, [0, 0.08, 0], [0, 0, 0], 28);
    k.tube(g, 0.52, 0.52, 0.08, rim, [0, 1.04, 0], [0, 0, 0], 28);
    k.tube(g, 0.08, 0.15, 1.05, enamel, [0, 0.95, -0.82], [-0.85, 0, 0], 14);
    k.tube(g, 0.26, 0.1, 0.24, rim, [0, 1.36, -1.24], [-0.85, 0, 0], 18);
    k.add(g, new THREE.TorusGeometry(0.46, 0.06, 10, 22, Math.PI), rim, [0, 1.0, 0], 1, [0, 0, 0]);
    for (const s of [-1, 1]) {
      k.ball(g, 0.17, k.mat(0xffffff, 0.2), [s * 0.2, 0.78, 0.48]);
      k.ball(g, 0.08, k.mat(0x1c2430, 0.2), [s * 0.18, 0.77, 0.63]);
      k.ball(g, 0.08, k.mat(0xff9f9a, 0.7), [s * 0.37, 0.52, 0.42], [1, 0.65, 0.4]);
      k.ball(g, 0.13, k.mat(0xf2a53a, 0.7), [s * 0.26, 0.05, 0.4], [1, 0.6, 1.5]);
    }
    k.add(g, new THREE.TorusGeometry(0.16, 0.03, 8, 16, Math.PI), k.mat(0x143a3a), [0, 0.56, 0.57], 1, [0, 0, Math.PI]);
    head.position.set(0, 1.05, 0);
    [[-0.22, 0.5, 0xff6a8a], [0.05, 0.66, 0xffd23f], [0.27, 0.46, 0xb084f0]].forEach(([x, h, c], n) => {
      k.tube(head, 0.03, 0.035, h, k.mat(0x3fae3a), [x, h / 2, (n % 2) * 0.12 - 0.06], [0, 0, -x * 0.4], 6);
      for (let i = 0; i < 6; i++) k.ball(head, 0.085, k.mat(c, 0.6), [x * 1.15 + Math.cos(i * 1.047) * 0.11, h + Math.sin(i * 1.047) * 0.11, (n % 2) * 0.12 - 0.04], [1, 1, 0.5]);
      k.ball(head, 0.07, k.mat(0xfff2c0), [x * 1.15, h, (n % 2) * 0.12], [1, 1, 0.6]);
    });
  } else {
    // the hedgehog, in an acorn helmet
    const back = k.mat(0x6a4a34, 0.95);
    const tip = k.mat(0xc9a57a, 0.9);
    k.ball(g, 0.62, back, [0, 0.62, -0.08], [1, 0.95, 1.05]);
    for (let i = 0; i < 46; i++) {
      const up = 0.12 + ((i * 0.37) % 1) * 1.35;
      const a = i * 2.39996;
      const d = new THREE.Vector3(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up));
      if (d.z > 0.45 && d.y < 0.8) continue;
      const spike = k.add(g, new THREE.ConeGeometry(0.075, 0.34, 6), i % 3 ? back : tip, [d.x * 0.7, 0.62 + d.y * 0.68, -0.08 + d.z * 0.72]);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    }
    head.position.set(0, 0.55, 0.36);
    k.ball(head, 0.38, k.mat(0xf0cfa2, 0.8), [0, 0, 0], [1, 0.9, 0.9]);
    k.add(head, new THREE.ConeGeometry(0.2, 0.42, 14), k.mat(0xf0cfa2, 0.8), [0, -0.05, 0.4], 1, [Math.PI / 2, 0, 0]);
    k.ball(head, 0.085, k.mat(0x20161a, 0.2), [0, -0.05, 0.62]);
    for (const s of [-1, 1]) {
      k.ball(head, 0.09, k.mat(0x20161a, 0.1), [s * 0.16, 0.12, 0.29]);
      k.ball(head, 0.03, k.mat(0xffffff, 0.2, 0, 0.6), [s * 0.14, 0.15, 0.37]);
      k.ball(head, 0.1, k.mat(0xe0b080, 0.8), [s * 0.32, 0.2, -0.02]);
      k.ball(g, 0.14, k.mat(0xe0b080, 0.8), [s * 0.28, 0.1, 0.36], [1, 0.7, 1.4]);
    }
    k.add(head, new THREE.SphereGeometry(0.33, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(0x9a6a34, 0.8), [0, 0.2, -0.04], [1.05, 0.8, 1.05]);
    k.tube(head, 0.03, 0.04, 0.16, k.mat(0x6a4526), [0, 0.52, -0.04], [0.2, 0, 0.2], 6);
  }
  weld(g);
  weld(head);
  g.add(head);
  castShadows(g);
  return { group: g, head };
}

// ---------------------------------------------------------------------------------------------- the bombs

export type BombKind = "rocket" | "ice" | "tomato";
export const BOMB_COLOR: Record<BombKind, number> = { rocket: 0xffa21e, ice: 0x45f0ff, tomato: 0xff4326 };

/** What lies on the lawn waiting for a ball: a firework cake, an ice lolly or a giant tomato. Its middle is at 0. */
export function buildBomb(kind: BombKind): THREE.Group {
  const k = new Kit();
  const g = new THREE.Group();
  if (kind === "rocket") {
    k.tube(g, 0.52, 0.52, 0.5, k.mat(0x3a4fc8, 0.5), [0, -0.42, 0], [0, 0, 0], 20);
    k.tube(g, 0.54, 0.54, 0.12, k.mat(0xffd23f, 0.4, 0, 0.3), [0, -0.42, 0], [0, 0, 0], 20);
    [[-0.24, 0.1, 0xff4f7a, 0.16], [0.26, 0.06, 0x38c8ff, -0.16], [0, -0.22, 0xffd23f, 0], [0.02, 0.24, 0x6be05a, 0]].forEach(([x, z, c, lean]) => {
      k.tube(g, 0.13, 0.13, 0.62, k.mat(c, 0.4, 0, 0.25), [x, 0.12, z], [0, 0, lean]);
      k.add(g, new THREE.ConeGeometry(0.19, 0.32, 14), k.mat(0xffffff, 0.4, 0, 0.3), [x - lean * 0.45, 0.58, z], 1, [0, 0, lean]);
    });
  } else if (kind === "ice") {
    k.box(g, 0.74, 1.0, 0.32, k.mat(0x5ee6ff, 0.12, 0, 0.45), [0, 0.12, 0]);
    k.tube(g, 0.37, 0.37, 0.32, k.mat(0x5ee6ff, 0.12, 0, 0.45), [0, 0.62, 0], [Math.PI / 2, 0, 0], 24);
    k.box(g, 0.76, 0.28, 0.34, k.mat(0xff7ab8, 0.2, 0, 0.35), [0, -0.12, 0]);
    k.box(g, 0.76, 0.24, 0.34, k.mat(0xffffff, 0.2, 0, 0.3), [0, 0.16, 0]);
    k.box(g, 0.17, 0.55, 0.1, k.mat(0xe0b878, 0.8), [0, -0.62, 0]);
    for (const [x, y] of [[-0.42, 0.75], [0.46, 0.2], [-0.44, -0.2]]) k.add(g, new THREE.OctahedronGeometry(0.12, 0), k.mat(0xe6fbff, 0.1, 0, 0.6), [x, y, 0.16]);
  } else {
    for (let i = 0; i < 6; i++) k.ball(g, 0.46, k.mat(0xf03a24, 0.18, 0, 0.18), [Math.cos(i * 1.047) * 0.2, 0, Math.sin(i * 1.047) * 0.2], [1, 1.08, 1]);
    for (let i = 0; i < 6; i++) k.ball(g, 0.2, k.mat(0x3fae3a, 0.6), [Math.cos(i * 1.047) * 0.24, 0.44, Math.sin(i * 1.047) * 0.24], [1.3, 0.22, 0.5], [0, -i * 1.047, -0.3]);
    k.tube(g, 0.05, 0.06, 0.26, k.mat(0x2d7a28), [0, 0.56, 0], [0, 0, 0.2], 8);
    k.ball(g, 0.1, k.mat(0xfff0a0, 0.3, 0, 1.4), [-0.05, 0.74, 0]);
    for (const s of [-1, 1]) {
      k.ball(g, 0.13, k.mat(0xffffff, 0.2), [s * 0.2, 0.1, 0.56]);
      k.ball(g, 0.06, k.mat(0x1c1418, 0.2), [s * 0.18, 0.09, 0.67]);
    }
  }
  weld(g);
  castShadows(g);
  return g;
}

// ---------------------------------------------------------------------------------------------- bosses

export type BossModel = {
  group: THREE.Group;
  /** How near a ball has to come to be a hit straight on. */
  radius: number;
  height: number;
  /** Walks on the spot; `hurt` 1..0 just after a hit. */
  animate: (time: number, hurt: number) => void;
};

/** Everything bobs, leans and squashes the same way when hit; each boss adds its own moves. */
function model(root: THREE.Group, body: THREE.Group, radius: number, height: number, moves: (t: number) => void, bounce = 0.16): BossModel {
  root.add(createContactShadow(radius * 1.05, 0.55), body);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !(mesh.material as THREE.Material).transparent) mesh.castShadow = true;
  });
  return {
    group: root,
    radius,
    height,
    animate(t, hurt) {
      body.position.y = Math.abs(Math.sin(t * 3.4)) * bounce + hurt * 0.5;
      body.rotation.z = Math.sin(t * 3.4) * 0.06 + Math.sin(t * 40) * hurt * 0.12;
      body.rotation.x = -hurt * 0.35;
      const squash = 1 - Math.sin(hurt * Math.PI) * 0.28;
      body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
      moves(t);
    },
  };
}


/** A big zombie from the feet up: the golf giant, the king, the emperor and the one on the mower are all him. */
function giant(k: Kit, body: THREE.Group, coat: number, trousers: number): { head: THREE.Group; arms: [THREE.Group, THREE.Group]; legs: [THREE.Group, THREE.Group] } {
  const legs = [-1, 1].map((s) => {
    const leg = new THREE.Group();
    leg.position.set(s * 0.55, 1.45, 0);
    k.tube(leg, 0.42, 0.34, 1.3, k.mat(trousers, 0.85), [0, -0.6, 0]);
    k.ball(leg, 0.42, k.mat(0x2a201c, 0.6), [0, -1.24, 0.16], [0.9, 0.55, 1.45]);
    body.add(leg);
    return leg;
  }) as [THREE.Group, THREE.Group];
  k.ball(body, 1.12, k.mat(coat, 0.75), [0, 2.35, 0], [1.05, 1.08, 0.85]);
  for (let i = 0; i < 3; i++) k.ball(body, 0.12, k.mat(0xfff2d0, 0.4), [0, 2.95 - i * 0.42, 0.86 + (i === 1 ? 0.1 : 0)], [1, 1, 0.6]);
  const arms = [-1, 1].map((s) => {
    const arm = new THREE.Group();
    arm.position.set(s * 1.12, 2.95, 0.1);
    k.ball(arm, 0.4, k.mat(coat, 0.75), [0, 0, 0]);
    k.tube(arm, 0.3, 0.26, 1.35, k.mat(coat, 0.75), [0, -0.12, 0.7], [Math.PI / 2 - 0.15, 0, 0]);
    k.ball(arm, 0.36, k.mat(SKIN), [0, -0.22, 1.45], [1, 0.85, 1.1]);
    body.add(arm);
    return arm;
  }) as [THREE.Group, THREE.Group];
  const head = new THREE.Group();
  head.position.set(0, 3.95, 0.15);
  k.ball(head, 0.88, k.mat(SKIN), [0, 0, 0], [1, 1.04, 0.95]);
  k.ball(head, 0.66, k.mat(SKIN_DARK), [0, -0.52, 0.24], [1.1, 0.62, 1]);
  for (const s of [-1, 1]) k.ball(head, 0.2, k.mat(SKIN_DARK), [s * 0.88, 0, 0], [0.6, 1.1, 0.8]);
  k.eyes(head, [0, 0.16, 0.7], 0.34, 0.27);
  k.grin(head, [0, -0.44, 0.86], 0.86, 0.26);
  body.add(head);
  return { head, arms, legs };
}

const walk = (legs: THREE.Group[], arms: THREE.Group[], t: number) => {
  legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 3.4 + i * Math.PI) * 0.4));
  arms.forEach((a, i) => (a.rotation.x = Math.sin(t * 3.4 + i * Math.PI) * 0.22));
};

function crown(k: Kit, to: THREE.Object3D, y: number, r: number, gem: number): THREE.Group {
  const g = new THREE.Group();
  const gold = k.mat(0xffcf3a, 0.22, 0.85, 0.12);
  k.tube(g, r, r * 1.04, r * 0.6, gold, [0, 0, 0], [0, 0, 0], 24);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + Math.PI / 2;
    k.add(g, new THREE.ConeGeometry(r * 0.22, r * 0.75, 8), gold, [Math.cos(a) * r * 0.84, r * 0.6, Math.sin(a) * r * 0.84]);
    k.ball(g, r * 0.12, k.mat(gem, 0.2, 0, 0.9), [Math.cos(a) * r * 1.03, 0, Math.sin(a) * r * 1.03]);
  }
  g.position.y = y;
  g.rotation.z = -0.1;
  to.add(g);
  return g;
}

const BUILD: Record<BossKind, (k: Kit, root: THREE.Group, body: THREE.Group) => BossModel> = {
  golfer(k, root, body) {
    const z = giant(k, body, 0x2f9d6a, 0xe8dcc0);
    for (const s of [-1, 1]) k.box(body, 0.22, 1.7, 0.12, k.mat(0xf6f2d8), [s * 0.62, 2.4, 0.74], [0.05, s * 0.4, 0]);
    k.ball(z.head, 0.94, k.mat(0xf6f2d8, 0.85), [0, 0.46, -0.04], [1.02, 0.62, 1.05]);
    k.ball(z.head, 0.62, k.mat(0x2f9d6a, 0.8), [0, 0.5, 0.78], [1, 0.14, 0.9], [0.2, 0, 0]);
    k.ball(z.head, 0.13, k.mat(0xe23b3b), [0, 1.04, -0.04]);
    // the club over his shoulder, and a ball the size of a melon
    const club = new THREE.Group();
    k.tube(club, 0.07, 0.07, 3.6, k.mat(0xc8d0da, 0.25, 0.9), [0, 1.1, 0]);
    k.tube(club, 0.12, 0.1, 0.9, k.mat(0x2a2a30, 0.9), [0, -0.4, 0]);
    k.box(club, 0.95, 0.5, 0.34, k.mat(0xdfe6ee, 0.2, 0.9), [0.4, 2.9, 0], [0, 0, 0.2]);
    club.position.set(0, -0.2, 1.45);
    club.rotation.set(-0.35, 0.3, -0.3);
    z.arms[1].add(club);
    k.ball(z.arms[0], 0.42, k.mat(0xffffff, 0.35), [0, 0.2, 1.65]);
    return model(root, body, 1.7, 5.2, (t) => {
      walk(z.legs, z.arms, t);
      z.head.rotation.z = Math.sin(t * 2.1) * 0.1;
    });
  },

  mower(k, root, body) {
    const red = k.mat(0xe0342c, 0.35, 0.1);
    const dark = k.mat(0x23262c, 0.8);
    k.box(body, 2.3, 0.62, 3.0, red, [0, 1.0, 0.3]);
    k.box(body, 1.7, 0.75, 1.3, red, [0, 1.55, 1.2]);
    k.box(body, 2.9, 0.4, 1.0, k.mat(0xffc928, 0.4), [0, 0.45, 1.9]);
    for (const s of [-1, 1]) k.ball(body, 0.24, k.mat(0xfff4b8, 0.2, 0, 1.4), [s * 0.55, 1.62, 1.86]);
    k.grin(body, [0, 1.2, 1.88], 1.1, 0.24);
    const wheels: THREE.Group[] = [];
    for (const [x, z, r] of [[-1.3, -0.7, 0.82], [1.3, -0.7, 0.82], [-1.2, 1.3, 0.52], [1.2, 1.3, 0.52]]) {
      const w = new THREE.Group();
      k.tube(w, r, r, 0.42, dark, [0, 0, 0], [0, 0, Math.PI / 2], 20);
      k.tube(w, r * 0.5, r * 0.5, 0.46, k.mat(0xffc928, 0.4), [0, 0, 0], [0, 0, Math.PI / 2]);
      for (let i = 0; i < 4; i++) k.box(w, 0.48, r * 0.16, r * 2.06, dark, [0, 0, 0], [(i / 4) * Math.PI, 0, 0]);
      w.position.set(x, r, z);
      body.add(w);
      wheels.push(w);
    }
    const blade = new THREE.Group();
    for (const a of [0, Math.PI / 2]) k.box(blade, 2.7, 0.07, 0.3, k.mat(0xdfe6ee, 0.2, 0.9), [0, 0, 0], [0.12, a, 0]);
    blade.position.set(0, 0.2, 2.35);
    body.add(blade);
    k.tube(body, 0.12, 0.12, 0.9, k.mat(0x8a9098, 0.3, 0.8), [0.75, 2.2, 1.1]);
    // the driver
    const man = new THREE.Group();
    const z = giant(k, man, 0x3a62b8, 0x3b4a66);
    z.legs.forEach((l) => (l.visible = false));
    k.ball(z.head, 0.92, k.mat(0xffc928, 0.7), [0, 0.42, -0.05], [1.02, 0.66, 1.04]);
    k.ball(z.head, 0.6, k.mat(0xffc928, 0.7), [0, 0.42, 0.8], [1, 0.13, 0.9]);
    man.scale.setScalar(0.72);
    man.position.set(0, 0.35, -0.55);
    body.add(man);
    k.add(body, new THREE.TorusGeometry(0.42, 0.07, 8, 20), dark, [0, 2.35, 0.55], 1, [1.0, 0, 0]);
    return model(root, body, 2.0, 4.0, (t) => {
      wheels.forEach((w) => (w.rotation.x = t * 3));
      blade.rotation.y = t * 22;
      man.position.x = Math.sin(t * 30) * 0.02;
      z.head.rotation.y = Math.sin(t * 1.6) * 0.4;
    }, 0.05);
  },

  mushroom(k, root, body) {
    const stem = k.mat(0xf7ecd6, 0.8);
    k.add(body, new THREE.LatheGeometry([[0, 0], [1.15, 0], [1.3, 0.4], [1.02, 1.2], [0.85, 2.3], [0.9, 3.1]].map(([x, y]) => new THREE.Vector2(x, y)), 28), stem, [0, 0.2, 0]);
    k.add(body, new THREE.TorusGeometry(1.0, 0.2, 10, 28), k.mat(0xfff8ea, 0.9), [0, 2.55, 0], [1, 1, 0.7], [Math.PI / 2, 0, 0]);
    const cap = new THREE.Group();
    k.add(cap, new THREE.SphereGeometry(2.25, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(0xe02a28, 0.35), [0, 0, 0], [1, 0.82, 1]);
    k.tube(cap, 2.22, 1.2, 0.3, k.mat(0xf3dfc0, 0.9), [0, -0.12, 0], [0, 0, 0], 32);
    for (const [up, n, size] of [[0.28, 8, 0.36], [0.72, 6, 0.32], [1.15, 4, 0.28]]) for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + up * 2.6;
      const r = 2.23;
      const spot = k.ball(cap, size * (1 + (i % 2) * 0.3), k.mat(0xffffff, 0.8), [Math.cos(a) * Math.cos(up) * r, Math.sin(up) * r * 0.82, Math.sin(a) * Math.cos(up) * r], [1, 1, 0.35]);
      spot.lookAt(spot.position.clone().multiplyScalar(2));
    }
    cap.position.y = 3.15;
    body.add(cap);
    k.eyes(body, [0, 2.0, 0.84], 0.38, 0.29, 0x7a4a2a);
    k.grin(body, [0, 1.3, 1.02], 0.95, 0.28);
    for (const s of [-1, 1]) {
      k.ball(body, 0.36, k.mat(0xffa7a0, 0.8), [s * 0.8, 1.5, 0.72], [0.6, 0.4, 0.3]);
      k.ball(body, 0.42, stem, [s * 0.6, 0.18, 0.5], [1, 0.55, 1.5]);
    }
    return model(root, body, 2.0, 5.0, (t) => {
      cap.rotation.z = Math.sin(t * 3.4 + 0.6) * 0.1;
      cap.scale.y = 1 + Math.sin(t * 6.8) * 0.04;
    }, 0.4);
  },

  pumpkin(k, root, body) {
    const orange = k.mat(0xff8418, 0.45);
    const deep = k.mat(0xe86a0c, 0.5);
    const p = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
      k.ball(p, 1.25, i % 2 ? orange : deep, [Math.sin(a) * 0.95, 0, Math.cos(a) * 0.95], [0.72, 1.25, 0.72]);
    }
    p.position.y = 2.35;
    body.add(p);
    const fire = k.mat(0xffc83a, 0.4, 0, 1.0);
    const tri = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 3);
    for (const s of [-1, 1]) k.add(p, tri, fire, [s * 0.68, 0.42, 1.72], 1, [Math.PI / 2, s * 0.2, 0]);
    k.add(p, tri, fire, [0, -0.02, 1.86], 0.45, [Math.PI / 2, 0, 0]);
    k.box(p, 1.7, 0.42, 0.3, fire, [0, -0.6, 1.72]);
    for (const [x, y] of [[-0.45, -0.44], [0.15, -0.44], [-0.15, -0.76], [0.5, -0.76]]) k.box(p, 0.22, 0.2, 0.36, orange, [x, y, 1.75]);
    k.tube(p, 0.2, 0.34, 0.9, k.mat(0x4f7a2a, 0.9), [0.05, 1.8, 0], [0.1, 0, -0.25], 8);
    k.ball(p, 0.5, k.mat(0x5fa034, 0.8), [0.6, 1.62, 0.1], [1.3, 0.16, 0.8], [0, 0, -0.2]);
    const vines: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const v = new THREE.Group();
      const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [s * 0.7, 0.3, 0.3], [s * 1.1, -0.3, 0.9], [s * 0.9, 0.2, 1.6]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      k.add(v, new THREE.TubeGeometry(curve, 20, 0.14, 8), k.mat(0x5fa034, 0.8));
      k.ball(v, 0.34, k.mat(0x7cc244, 0.8), [s * 0.9, 0.2, 1.7], [1, 0.4, 1.2]);
      v.position.set(s * 1.6, 2.5, 0.2);
      body.add(v);
      vines.push(v);
      k.ball(body, 0.5, k.mat(0x5fa034, 0.8), [s * 0.8, 0.4, 0.5], [0.8, 0.8, 1.4]);
    }
    return model(root, body, 2.1, 4.8, (t) => vines.forEach((v, i) => (v.rotation.x = Math.sin(t * 3 + i * 2) * 0.3)), 0.5);
  },

  snowman(k, root, body) {
    const snow = k.mat(0xf6fbff, 0.95);
    k.ball(body, 1.55, snow, [0, 1.35, 0], [1.05, 0.95, 1]);
    k.ball(body, 1.12, snow, [0, 3.1, 0]);
    const head = new THREE.Group();
    head.position.set(0, 4.5, 0);
    k.ball(head, 0.85, snow, [0, 0, 0]);
    k.eyes(head, [0, 0.2, 0.68], 0.32, 0.24, 0x24303c);
    k.add(head, new THREE.ConeGeometry(0.17, 1.1, 12), k.mat(0xff7a1a, 0.6), [0, 0, 1.25], 1, [Math.PI / 2, 0, 0]);
    k.grin(head, [0, -0.36, 0.74], 0.75, 0.2);
    k.tube(head, 0.95, 0.95, 0.1, k.mat(0x22242c, 0.6), [0, 0.68, 0]);
    k.tube(head, 0.62, 0.58, 0.95, k.mat(0x22242c, 0.6), [0, 1.16, 0]);
    k.tube(head, 0.63, 0.63, 0.2, k.mat(0xe23b3b), [0, 0.84, 0]);
    body.add(head);
    k.add(body, new THREE.TorusGeometry(0.85, 0.22, 10, 26), k.mat(0xe23b3b, 1), [0, 3.86, 0], [1, 1, 0.9], [Math.PI / 2, 0, 0]);
    k.box(body, 0.42, 1.2, 0.16, k.mat(0xe23b3b, 1), [0.5, 3.2, 1.0], [-0.1, 0.2, 0.1]);
    for (let i = 0; i < 3; i++) k.ball(body, 0.13, k.mat(0x22242c), [0, 3.4 - i * 0.42, 1.08 + (i % 2) * 0.04]);
    const wood = k.mat(0x6a4526, 0.95);
    const arms = [-1, 1].map((s) => {
      const a = new THREE.Group();
      k.tube(a, 0.09, 0.13, 1.9, wood, [s * 0.75, 0.45, 0.5], [0.6, 0, -s * 1.0], 7);
      for (const f of [-0.5, 0.1, 0.6]) k.tube(a, 0.05, 0.07, 0.6, wood, [s * 1.62, 1.0, 1.0], [0.6 + f * 0.6, 0, -s * (0.8 + f)], 6);
      a.position.set(s * 0.9, 3.2, 0);
      body.add(a);
      return a;
    });
    return model(root, body, 1.8, 5.8, (t) => {
      arms.forEach((a, i) => (a.rotation.x = Math.sin(t * 3.4 + i * 2.4) * 0.3));
      head.rotation.y = Math.sin(t * 1.7) * 0.35;
    }, 0.45);
  },

  bee(k, root, body) {
    const yellow = k.mat(0xffc81e, 0.9);
    const black = k.mat(0x231d1c, 0.95);
    const b = new THREE.Group();
    b.position.y = 3.0;
    k.ball(b, 1.5, yellow, [0, 0, 0], [1, 0.95, 1.2]);
    for (const [z, r] of [[-0.72, 1.36], [0.16, 1.53]]) k.add(b, new THREE.CylinderGeometry(r, r * (z < 0 ? 0.88 : 1), 0.5, 28, 1), black, [0, 0, z], [1, 1, 0.96], [Math.PI / 2, 0, 0]);
    k.add(b, new THREE.ConeGeometry(0.24, 1.0, 12), black, [0, -0.1, -2.1], 1, [-Math.PI / 2, 0, 0]);
    k.ball(b, 0.98, k.mat(0x35302c, 0.9), [0, 0.12, 1.55], [1, 0.95, 0.8]);
    k.eyes(b, [0, 0.36, 2.15], 0.42, 0.36, 0xffc81e);
    k.grin(b, [0, -0.36, 2.2], 0.85, 0.24);
    for (const s of [-1, 1]) {
      k.tube(b, 0.05, 0.05, 0.9, black, [s * 0.35, 1.2, 1.9], [0.5, 0, -s * 0.35], 6);
      k.ball(b, 0.15, yellow, [s * 0.52, 1.58, 2.12]);
      for (let i = 0; i < 3; i++) k.tube(b, 0.08, 0.06, 0.9, black, [s * 0.75, -1.45, -0.5 + i * 0.6], [0, 0, s * 0.35], 6);
    }
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.55, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });
    const wings = [-1, 1].map((s) => {
      const w = new THREE.Group();
      k.ball(w, 1, glass, [s * 1.35, 0, 0], [1.4, 0.05, 0.72]);
      k.ball(w, 1, glass, [s * 0.95, -0.05, -0.9], [0.95, 0.05, 0.5]);
      w.position.set(s * 0.45, 1.3, 0.1);
      b.add(w);
      return w;
    });
    body.add(b);
    return model(root, body, 2.0, 5.2, (t) => {
      b.position.y = 3.0 + Math.sin(t * 2.2) * 0.45;
      b.position.x = Math.sin(t * 1.3) * 0.7;
      wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * (-0.35 + Math.sin(t * 46) * 0.5)));
    }, 0);
  },

  snail(k, root, body) {
    const slime = k.mat(0x9fd05a, 0.3);
    k.ball(body, 1.0, slime, [0, 0.5, 0.1], [1.05, 0.55, 2.7]);
    const neck = new THREE.Group();
    neck.position.set(0, 0.7, 2.0);
    k.ball(neck, 0.78, slime, [0, 0.75, 0.2], [0.95, 1.5, 0.95]);
    for (const s of [-1, 1]) {
      k.tube(neck, 0.11, 0.16, 1.2, slime, [s * 0.4, 2.2, 0.25], [0.15, 0, -s * 0.22], 10);
      k.ball(neck, 0.38, k.mat(0xffffff, 0.2), [s * 0.54, 2.85, 0.34]);
      k.ball(neck, 0.18, k.mat(0x111111, 0.2), [s * 0.5, 2.84, 0.66]);
      k.box(neck, 0.75, 0.16, 0.3, k.mat(0x4a7a24, 0.8), [s * 0.54, 3.22, 0.46], [0, 0, s * 0.35]);
    }
    k.grin(neck, [0, 0.95, 0.94], 0.95, 0.28);
    body.add(neck);
    // the shell: a coil of ever smaller rings, with a rocket motor's stripes
    const shell = new THREE.Group();
    const coil = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const a = t * Math.PI * 4.4;
      const r = 1.35 * (1 - t * 0.88);
      coil.push(new THREE.Vector3(t * 0.2, Math.sin(a) * r, Math.cos(a) * r));
    }
    const line = new THREE.CatmullRomCurve3(coil);
    k.ball(shell, 1.7, k.mat(0xb8562a, 0.4), [0, 0, 0], [0.62, 1, 1]);
    for (const s of [-1, 1]) {
      const side = k.add(shell, new THREE.TubeGeometry(line, 90, 0.27, 8), k.mat(0xf2b04a, 0.35), [s * 0.78, 0, 0]);
      side.scale.x = s;
    }
    k.add(shell, new THREE.TorusGeometry(1.6, 0.3, 10, 36), k.mat(0xd8783a, 0.4), [0, 0, 0], [1, 1, 2.6], [0, Math.PI / 2, 0]);
    shell.position.set(0, 2.25, -0.4);
    body.add(shell);
    return model(root, body, 2.1, 4.2, (t) => {
      body.scale.z *= 1 + Math.sin(t * 3.4) * 0.08;
      neck.rotation.x = Math.sin(t * 3.4) * 0.12;
      neck.rotation.y = Math.sin(t * 1.3) * 0.25;
    }, 0.04);
  },

  gnome(k, root, body) {
    const steel = k.mat(0xb8c4d2, 0.25, 0.85);
    const blue = k.mat(0x2a78e4, 0.35, 0.25);
    k.tube(body, 1.05, 1.45, 2.1, blue, [0, 1.95, 0], [0, 0, 0], 22);
    k.tube(body, 1.42, 1.46, 0.22, steel, [0, 0.98, 0], [0, 0, 0], 22);
    k.tube(body, 1.2, 1.26, 0.26, k.mat(0x23262c), [0, 1.8, 0], [0, 0, 0], 22);
    k.box(body, 0.56, 0.42, 0.14, k.mat(0xffcf3a, 0.25, 0.8), [0, 1.8, 1.24]);
    const head = new THREE.Group();
    head.position.set(0, 3.65, 0);
    k.ball(head, 0.88, k.mat(0xffd0a6, 0.5), [0, 0, 0]);
    k.box(head, 1.35, 0.42, 0.4, k.mat(0x23262c, 0.4, 0.5), [0, 0.18, 0.66]);
    for (const s of [-1, 1]) k.ball(head, 0.17, k.mat(0xff3b30, 0.3, 0, 2.2), [s * 0.34, 0.18, 0.84]);
    k.ball(head, 0.24, k.mat(0xff9a8a, 0.5), [0, -0.1, 0.92]);
    k.add(head, new THREE.ConeGeometry(0.85, 1.7, 18), k.mat(0xffffff, 0.95), [0, -0.95, 0.42], [1, 1, 0.6], [Math.PI - 0.12, 0, 0]);
    k.add(head, new THREE.ConeGeometry(0.98, 2.5, 22), k.mat(0xe02a28, 0.4), [0, 1.62, 0]);
    k.tube(head, 0.99, 1.0, 0.2, steel, [0, 0.46, 0]);
    k.ball(head, 0.2, k.mat(0x5affe0, 0.3, 0, 1.8), [0, 2.95, 0]);
    body.add(head);
    const arms = [-1, 1].map((s) => {
      const a = new THREE.Group();
      k.ball(a, 0.36, steel, [0, 0, 0]);
      for (let i = 0; i < 4; i++) k.tube(a, 0.22, 0.22, 0.24, i % 2 ? steel : k.mat(0x5a6472, 0.4, 0.7), [0, -0.06 * i, 0.4 + i * 0.27], [Math.PI / 2, 0, 0]);
      for (const c of [-1, 1]) k.box(a, 0.14, 0.2, 0.6, k.mat(0xffcf3a, 0.3, 0.7), [c * 0.2, -0.24, 1.6], [0, -c * 0.3, 0]);
      a.position.set(s * 1.25, 2.75, 0.1);
      body.add(a);
      return a;
    });
    const legs = [-1, 1].map((s) => {
      const l = new THREE.Group();
      l.position.set(s * 0.6, 0.95, 0);
      k.tube(l, 0.24, 0.3, 0.7, steel, [0, -0.35, 0]);
      k.box(l, 0.7, 0.34, 1.15, k.mat(0x3a2a20, 0.7), [0, -0.76, 0.2]);
      body.add(l);
      return l;
    });
    return model(root, body, 1.8, 6.0, (t) => {
      walk(legs, arms, t);
      head.rotation.y = Math.round(Math.sin(t * 1.4) * 2) * 0.22;
    }, 0.1);
  },

  caterpillar(k, root, body) {
    const parts: THREE.Group[] = [];
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const r = 1.02 - i * 0.07;
      k.ball(g, r, k.mat(i % 2 ? 0xffd23f : 0x6acb3a, 0.45), [0, r, 0]);
      for (const s of [-1, 1]) k.ball(g, 0.24, k.mat(0xff7a2a, 0.5), [s * r * 0.75, 0.16, 0.05], [1, 0.8, 1.2]);
      k.add(g, new THREE.ConeGeometry(0.13, 0.5, 8), k.mat(0xff4f7a, 0.5), [0, r * 2.08, 0]);
      g.position.set(0, 0, -i * 1.05);
      body.add(g);
      parts.push(g);
    }
    // the front of him stands up to look over the garden
    const chest = new THREE.Group();
    k.ball(chest, 1.02, k.mat(0xffd23f, 0.45), [0, 1.9, 0.35]);
    const head = new THREE.Group();
    head.position.set(0, 3.75, 0.7);
    k.ball(head, 1.2, k.mat(0x6acb3a, 0.4), [0, 0, 0], [1.05, 1, 0.95]);
    k.eyes(head, [0, 0.28, 0.92], 0.46, 0.38, 0x2f6a1a);
    k.grin(head, [0, -0.46, 1.04], 1.15, 0.32);
    for (const s of [-1, 1]) {
      k.tube(head, 0.06, 0.08, 1.0, k.mat(0x2f6a1a), [s * 0.5, 1.4, 0], [0, 0, -s * 0.35], 8);
      k.ball(head, 0.24, k.mat(0xff4f7a, 0.4), [s * 0.68, 1.95, 0]);
      k.ball(head, 0.24, k.mat(0xff9a9a, 0.7), [s * 0.86, -0.14, 0.78], [1, 0.7, 0.4]);
    }
    chest.add(head);
    body.add(chest);
    return model(root, body, 1.9, 5.2, (t) => {
      parts.forEach((g, i) => {
        g.position.y = Math.max(0, Math.sin(t * 5 - i * 0.9)) * 0.4;
        g.position.x = Math.sin(t * 2 - i * 0.7) * 0.35 * (i / 3);
      });
      chest.rotation.x = Math.sin(t * 2.5) * 0.08;
      head.rotation.z = Math.sin(t * 2) * 0.16;
    }, 0.05);
  },

  king(k, root, body) {
    const z = giant(k, body, 0x6c35d4, 0x3a2570);
    crown(k, z.head, 0.98, 0.72, 0xff2f5a);
    cape(k, body, 0xc4223c);
    const staff = new THREE.Group();
    k.tube(staff, 0.09, 0.09, 3.4, k.mat(0xffcf3a, 0.25, 0.85), [0, 0.3, 0]);
    k.ball(staff, 0.4, k.mat(0x6be03a, 0.2, 0, 0.8), [0, 2.2, 0]);
    staff.position.set(0, -0.2, 1.45);
    z.arms[1].add(staff);
    return model(root, body, 1.8, 5.6, (t) => {
      walk(z.legs, z.arms, t);
      z.head.rotation.z = Math.sin(t * 1.9) * 0.09;
    });
  },

  emperor(k, root, body) {
    const z = giant(k, body, 0x1c1c2a, 0x101018);
    crown(k, z.head, 1.02, 0.86, 0x38e8ff);
    crown(k, z.head, 1.75, 0.5, 0xff3bd0);
    cape(k, body, 0xffb81e);
    for (const s of [-1, 1]) {
      k.ball(body, 0.66, k.mat(0xffcf3a, 0.22, 0.85, 0.1), [s * 1.2, 3.2, 0], [1, 0.62, 1]);
      for (let i = 0; i < 3; i++) k.add(body, new THREE.ConeGeometry(0.14, 0.6, 8), k.mat(0xffcf3a, 0.22, 0.85), [s * (1.0 + i * 0.28), 3.75 - i * 0.12, 0], 1, [0, 0, -s * i * 0.3]);
    }
    for (let i = 0; i < 4; i++) k.ball(body, 0.12, k.mat(0xffcf3a, 0.22, 0.85), [0.42, 2.9 - i * 0.36, 0.96]);
    // the ten bosses he has sent before him, as gems flying round him
    const ring = new THREE.Group();
    const gems = [0xff3b5c, 0xff8a2b, 0xffd23f, 0x7dff4a, 0x38e8ff, 0x4a7aff, 0xb46bff, 0xff6ad5, 0xffffff, 0x5affc0];
    gems.forEach((c, i) => {
      const a = (i / gems.length) * Math.PI * 2;
      k.add(ring, new THREE.OctahedronGeometry(0.26, 0), k.mat(c, 0.2, 0, 1.1), [Math.cos(a) * 2.6, Math.sin(a * 3) * 0.25, Math.sin(a) * 2.6]);
    });
    ring.position.y = 2.6;
    body.add(ring);
    return model(root, body, 2.0, 6.2, (t) => {
      walk(z.legs, z.arms, t);
      z.head.rotation.z = Math.sin(t * 1.9) * 0.08;
      ring.rotation.y = t * 1.3;
      ring.children.forEach((g, i) => (g.rotation.y = t * 3 + i));
    });
  },
};

function cape(k: Kit, body: THREE.Group, color: number): void {
  const geo = new THREE.CylinderGeometry(1.0, 1.75, 3.1, 24, 1, true, Math.PI / 2, Math.PI);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: THREE.DoubleSide });
  k.add(body, geo, m, [0, 1.9, -0.25], [1, 1, 0.8]);
  k.add(body, new THREE.TorusGeometry(0.95, 0.26, 10, 26), k.mat(0xffffff, 1), [0, 3.3, -0.05], [1, 1, 0.8], [Math.PI / 2, 0, 0]);
}

export function buildBoss(kind: BossKind): BossModel {
  return BUILD[kind](new Kit(), new THREE.Group(), new THREE.Group());
}
