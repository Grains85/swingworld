// The garden's cast, used by every game that plays in it: armored undead garden raiders, botanical
// energy turrets, tactical blast wards, and the eleven bosses. Everyone faces +z (the player).
import * as THREE from "three";
import { castShadows, Kit, weld } from "../../shared/figureKit";
import { createContactShadow } from "../../arena/proArenaAssets";
import type { BossKind, HatKind } from "./levels";
import { faceDetails, GIANT, sculptedZombie, zombieParts, ZOMBIES } from "./zombie";
import { castSculpture } from "../../shared/sculpt";

// ---------------------------------------------------------------------------------------------- hats

/** Armored raider headgear for a garden zombie; sits on the head's top (y 0 = the crown's brim). */
export function buildHat(kind: HatKind | "moss" | "flowerpot" | "birdhouse"): THREE.Group {
  const k = new Kit();
  const g = new THREE.Group();
  const iron = k.mat(0x363d46, 0.36, 0.78);
  const darkIron = k.mat(0x22272e, 0.42, 0.76);
  const bronze = k.mat(0xb88636, 0.3, 0.82);
  const emeraldGlow = k.mat(0x34e87a, 0.15, 0.1, 1.25);
  const disc = (r: number, h: number, m: THREE.Material, y = 0) => k.tube(g, r, r, h, m, [0, y, 0]);
  switch (kind) {
    case "moss": {
      // no hat at all, but a hundred years of garden: moss, a few mushrooms and a dead branch
      for (let i = 0; i < 16; i++) k.add(g, new THREE.IcosahedronGeometry(0.1 + (i % 3) * 0.035, 1), k.mat([0x53762a, 0x6f9236, 0x456322][i % 3], 1), [Math.cos(i * 2.4) * 0.095 * Math.sqrt(i), 0.17 - i * 0.012, Math.sin(i * 2.4) * 0.09 * Math.sqrt(i)], [1, 0.62, 1]);
      for (const [x, z, h] of [[-0.12, 0.1, 0.3], [0.02, 0.16, 0.2], [-0.2, -0.02, 0.17]]) {
        k.tube(g, 0.028, 0.04, h, k.mat(0xd8ccb0, 0.8), [x, 0.18 + h / 2, z], [0, 0, x * -0.8], 9);
        k.add(g, new THREE.SphereGeometry(0.05 + h * 0.3, 16, 9, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(0x8a4a2a, 0.55), [x * 1.1, 0.16 + h, z], [1, 0.7, 1]);
      }
      k.tube(g, 0.018, 0.035, 0.5, k.mat(0x4a3a2a, 0.95), [0.18, 0.36, -0.05], [0, 0, -0.45], 7);
      k.tube(g, 0.01, 0.018, 0.24, k.mat(0x4a3a2a, 0.95), [0.32, 0.5, -0.05], [0, 0, 0.35], 6);
      break;
    }
    case "flowerpot":
      // Weathered bronze siege pot-helm with glowing moss-crystal crest
      k.tube(g, 0.28, 0.43, 0.5, k.mat(0x7c482a, 0.45, 0.65), [0, 0.22, 0]);
      k.tube(g, 0.46, 0.46, 0.12, darkIron, [0, -0.02, 0]);
      k.add(g, new THREE.OctahedronGeometry(0.14, 0), emeraldGlow, [0, 0.54, 0]);
      break;
    case "birdhouse":
      // Iron-bound lantern-cage helm with glowing amber spirit core
      k.box(g, 0.58, 0.48, 0.54, darkIron, [0, 0.22, 0]);
      for (const s of [-1, 1]) k.box(g, 0.52, 0.08, 0.66, bronze, [s * 0.18, 0.54, 0], [0, 0, -s * 0.62]);
      k.ball(g, 0.13, k.mat(0xff9828, 0.15, 0.1, 1.4), [0, 0.22, 0.22]);
      break;
    case "cap":
      // Dark tactical steel visor cap with crimson emblem
      k.ball(g, 0.43, darkIron, [0, 0.04, -0.02], [1.02, 0.58, 1.06]);
      k.box(g, 0.46, 0.06, 0.34, iron, [0, 0.02, 0.44], [0.16, 0, 0]);
      k.ball(g, 0.06, k.mat(0xe03a2e, 0.25, 0.2, 0.8), [0, 0.22, 0.36]);
      break;
    case "sunhat":
      // Broad-brimmed obsidian & bronze war hat with tactical visor
      disc(0.66, 0.05, darkIron);
      k.ball(g, 0.38, iron, [0, 0.06, 0], [1, 0.85, 1]);
      k.tube(g, 0.39, 0.4, 0.1, bronze, [0, 0.08, 0]);
      k.box(g, 0.46, 0.12, 0.06, k.mat(0xff8c24, 0.15, 0.1, 1.1), [0, -0.22, 0.46]);
      break;
    case "straw":
      // Weathered bronze-rimmed frontier ranger hat
      disc(0.62, 0.05, k.mat(0x6e5436, 0.75));
      k.tube(g, 0.22, 0.36, 0.4, k.mat(0x5c442c, 0.78), [0, 0.2, 0]);
      k.tube(g, 0.35, 0.39, 0.09, bronze, [0, 0.06, 0]);
      break;
    case "witch":
      // Dark obsidian warlock hood-spire with glowing emerald rune band
      disc(0.66, 0.05, k.mat(0x1f1930, 0.65, 0.35));
      k.add(g, new THREE.ConeGeometry(0.36, 0.74, 14), k.mat(0x281e42, 0.65, 0.35), [0, 0.36, 0]);
      k.add(g, new THREE.ConeGeometry(0.14, 0.4, 10), k.mat(0x281e42, 0.65, 0.35), [0.12, 0.76, 0], 1, [0, 0, -0.78]);
      k.tube(g, 0.33, 0.37, 0.11, emeraldGlow, [0, 0.08, 0]);
      break;
    case "beanie":
      // Dark crimson iron-riveted vanguard skullcap with collar guard
      k.ball(g, 0.42, k.mat(0x7c2028, 0.6, 0.3), [0, 0, 0], [1, 0.95, 1]);
      k.tube(g, 0.44, 0.44, 0.14, darkIron, [0, 0, 0]);
      k.tube(g, 0.34, 0.36, 0.16, darkIron, [0, -0.72, 0]);
      break;
    case "flowers":
      // Crown of dark thorns & glowing emerald shards
      k.add(g, new THREE.TorusGeometry(0.39, 0.055, 8, 22), darkIron, [0, 0.03, 0], 1, [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        k.add(g, new THREE.ConeGeometry(0.06, 0.24, 6), i % 2 ? bronze : emeraldGlow, [Math.cos(a) * 0.4, 0.14, Math.sin(a) * 0.4]);
      }
      break;
    case "rainhat":
      // Brushed-bronze legionary storm-helm
      k.ball(g, 0.43, bronze, [0, -0.02, 0], [1, 0.84, 1]);
      k.tube(g, 0.43, 0.64, 0.1, darkIron, [0, 0, -0.06], [-0.1, 0, 0]);
      break;
    case "space": {
      // Dark armored exo-dome with glowing cyan sensor ring
      const glass = new THREE.MeshPhysicalMaterial({ color: 0x38d8ff, transparent: true, opacity: 0.32, roughness: 0.08, clearcoat: 1, depthWrite: false });
      k.ball(g, 0.56, glass, [0, -0.26, 0.06]).renderOrder = 2;
      k.add(g, new THREE.TorusGeometry(0.42, 0.09, 10, 24), darkIron, [0, -0.74, 0.04], 1, [Math.PI / 2, 0, 0]);
      k.tube(g, 0.02, 0.02, 0.32, iron, [0.3, 0.32, 0]);
      k.ball(g, 0.065, k.mat(0x00e5ff, 0.2, 0.1, 1.4), [0.3, 0.48, 0]);
      break;
    }
    case "horns":
      k.ball(g, 0.43, iron, [0, -0.02, 0], [1, 0.9, 1]);
      k.tube(g, 0.44, 0.44, 0.1, bronze, [0, 0, 0]);
      for (const s of [-1, 1]) {
        k.tube(g, 0.08, 0.13, 0.32, k.mat(0xd8cbb0, 0.45), [s * 0.5, 0.12, 0], [0, 0, -s * 1.1]);
        k.add(g, new THREE.ConeGeometry(0.08, 0.38, 10), k.mat(0xd8cbb0, 0.45), [s * 0.68, 0.34, 0], 1, [0, 0, -s * 0.15]);
      }
      break;
    case "party":
      // Spiked dark-iron & bronze war-crown
      k.add(g, new THREE.ConeGeometry(0.32, 0.72, 10), darkIron, [0, 0.34, 0]);
      k.tube(g, 0.22, 0.28, 0.1, bronze, [0, 0.22, 0]);
      k.add(g, new THREE.OctahedronGeometry(0.1, 0), k.mat(0xff6a28, 0.15, 0.1, 1.3), [0, 0.74, 0]);
      break;
  }
  wear(g, 0.12);
  weld(g);
  return g;
}

/** Everything that has been lying in the earth looks like it. */
function wear(g: THREE.Object3D, much: number): void {
  const earth = new THREE.Color(0x4a3c2a);
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m?.color || m.vertexColors || m.transparent || m.emissiveIntensity > 1 || m.userData.worn) return;
    m.userData.worn = true;
    m.color.lerp(earth, much);
    m.roughness = Math.min(1, m.roughness + much * 0.75);
  });
}

// ---------------------------------------------------------------------------------------------- zombies

/**
 * An ordinary zombie, one of the three in zombie.ts (`variant` says which), in clothes of this colour and with
 * something on its head. Its parts are named (head, hat, leftArm, rightArm, leftLeg, rightLeg) for whoever makes it
 * walk. About 2.6 m tall.
 */
export function buildZombie(hat: Parameters<typeof buildHat>[0], clothes: number, variant = 0, coarse = 1): THREE.Group {
  const g = sculptedZombie(clothes, variant, coarse);
  g.add(createContactShadow(0.74, 0.52));
  const top = buildHat(hat);
  top.name = "hat";
  top.scale.setScalar(ZOMBIES[variant % ZOMBIES.length].dress === "coat" ? 0.76 : 0.72);
  top.position.set(0.01, 0.23, -0.035);
  top.rotation.set(-0.08, 0, variant % 2 ? -0.13 : 0.1);
  castShadows(top);
  g.getObjectByName("head")!.add(top);
  return g;
}

// ---------------------------------------------------------------------------------------------- tactical botanical turrets

export type FriendKind = "sunflower" | "can" | "hedgehog";

/** Fortified botanical turrets that hold the garden. head nods/aims. */
export function buildFriend(kind: FriendKind): { group: THREE.Group; head: THREE.Object3D } {
  const k = new Kit();
  const g = new THREE.Group();
  const head = new THREE.Group();
  const obsidian = k.mat(0x232a32, 0.42, 0.72);
  const bronze = k.mat(0xc29038, 0.28, 0.84);
  const emeraldCore = k.mat(0x22e878, 0.12, 0.18, 1.35);
  const goldGlow = k.mat(0xffbe30, 0.15, 0.2, 1.15);
  const stone = k.mat(0x4a5258, 0.82, 0.15);
  g.add(createContactShadow(0.76, 0.5));

  if (kind === "sunflower") {
    // Emerald Solar Prism Turret: obsidian & bronze pedestal cradling a glowing faceted emerald crystal
    k.tube(g, 0.62, 0.7, 0.34, stone, [0, 0.17, 0], [0, 0, 0], 8);
    k.tube(g, 0.54, 0.58, 0.14, bronze, [0, 0.38, 0], [0, 0, 0], 16);
    k.tube(g, 0.24, 0.38, 0.72, obsidian, [0, 0.78, 0], [0, 0, 0], 10);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.box(g, 0.12, 0.62, 0.16, bronze, [Math.cos(a) * 0.36, 0.82, Math.sin(a) * 0.36], [0, -a, 0]);
    }
    head.position.set(0, 1.65, 0);
    k.add(head, new THREE.OctahedronGeometry(0.46, 0), emeraldCore, [0, 0.08, 0], [0.9, 1.35, 0.9]);
    k.add(head, new THREE.TorusGeometry(0.58, 0.055, 8, 22), bronze, [0, 0.05, 0], 1, [Math.PI / 4, 0, 0]);
    k.add(head, new THREE.TorusGeometry(0.58, 0.055, 8, 22), bronze, [0, 0.05, 0], 1, [-Math.PI / 4, 0, 0]);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.add(head, new THREE.ConeGeometry(0.08, 0.32, 6), goldGlow, [Math.cos(a) * 0.64, Math.sin(a) * 0.64, 0], 1, [0, 0, a - Math.PI / 2]);
    }
  } else if (kind === "can") {
    // Bronze-and-Emerald Botanical Artillery Cannon
    k.tube(g, 0.66, 0.74, 0.38, stone, [0, 0.19, 0], [0, 0, 0], 8);
    k.tube(g, 0.52, 0.58, 0.5, obsidian, [0, 0.58, 0], [0, 0, 0], 14);
    k.add(g, new THREE.TorusGeometry(0.56, 0.06, 8, 20), bronze, [0, 0.82, 0], 1, [Math.PI / 2, 0, 0]);
    head.position.set(0, 1.15, 0);
    k.box(head, 0.68, 0.52, 0.72, obsidian, [0, 0, 0]);
    k.tube(head, 0.18, 0.24, 1.15, bronze, [0, 0.06, -0.68], [Math.PI / 2, 0, 0], 14);
    k.add(head, new THREE.TorusGeometry(0.22, 0.05, 8, 16), emeraldCore, [0, 0.06, -1.24]);
    k.add(head, new THREE.OctahedronGeometry(0.24, 0), emeraldCore, [0, 0.38, 0.08]);
  } else {
    // Obsidian Thorn-Ward Bastion: armored basalt dome bristling with glowing emerald-tipped spikes
    k.tube(g, 0.66, 0.74, 0.26, stone, [0, 0.13, 0], [0, 0, 0], 8);
    k.add(g, new THREE.IcosahedronGeometry(0.62, 1), obsidian, [0, 0.6, 0], [1.05, 0.9, 1.05]);
    k.add(g, new THREE.TorusGeometry(0.62, 0.05, 8, 20), bronze, [0, 0.42, 0], 1, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 18; i++) {
      const up = 0.2 + ((i * 0.37) % 1) * 1.15;
      const a = i * 2.39996;
      const d = new THREE.Vector3(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up));
      const spike = k.add(g, new THREE.ConeGeometry(0.085, 0.42, 6), i % 2 ? emeraldCore : bronze, [d.x * 0.72, 0.62 + d.y * 0.68, d.z * 0.72]);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    }
    head.position.set(0, 1.16, 0);
    k.add(head, new THREE.OctahedronGeometry(0.28, 0), emeraldCore, [0, 0.1, 0], [1, 1.3, 1]);
  }
  // The face rides the existing cheering joint. Weld all details with the head.
  const sprout = kind === "can";
  const z = sprout ? .34 : .49;
  const green = k.mat(sprout ? 0x8dd51a : kind === "sunflower" ? 0x4ab537 : 0xff8a30, .58, .02, .13);
  const ink = k.mat(0x19112b, .4, .04);
  const pearl = k.mat(0xfffce5, .42, 0, .44);
  k.add(head, new THREE.SphereGeometry(.53, 14, 10), green, [0, .04, z], [1, .91, .85]);
  for (const side of [-1, 1]) {
    if (sprout) k.box(head,.24,.055,.07,ink,[side*.19,.34,z+.38],[0,0,side*.33]);
    k.add(head, new THREE.SphereGeometry(.18, 10, 7), pearl, [side*.19, .13, z+.35], [.94,1.14,.58]);
    k.add(head, new THREE.SphereGeometry(.112, 9, 6), ink, [side*.166, .13, z+.43], [.93,1.22,.55]);
    k.add(head, new THREE.SphereGeometry(.04, 6, 4), pearl, [side*.166-.028, .18, z+.48]);
    k.add(head, new THREE.SphereGeometry(.28, 8, 5), green, [side*.18,.58,z], [1,.41,.42], [0,0,side*.62]);
  }
  k.add(head, new THREE.TorusGeometry(.14,.032,5,10,Math.PI), ink, [0,-.076,z+.424], [1,.72,1], [0,0,Math.PI]);
  weld(g);
  weld(head);
  g.add(head);
  castShadows(g);
  return { group: g, head };
}

// ---------------------------------------------------------------------------------------------- tactical blast wards

export type BombKind = "slime" | "tnt" | "rocket" | "ice" | "tomato";
export const BOMB_COLOR: Record<BombKind, number> = { slime: 0x99ff22, tnt: 0xff172c, rocket: 0xffa21e, ice: 0x38e8ff, tomato: 0xff4326 };

/** Tactical ordnance on the battlefield: brass mortar pod, crystalline frost core, or magma blast orb. */
export function buildBomb(kind: BombKind): THREE.Group {
  const k = new Kit();
  const g = new THREE.Group();
  const darkIron = k.mat(0x232a32, 0.38, 0.78);
  const bronze = k.mat(0xc29038, 0.28, 0.84);
  if (kind === "slime") {
    const gel = k.mat(0x7cee12, 0.13, 0, 0.32);
    k.ball(g, 0.76, gel, [0, 0, 0]);
    for (const x of [-0.28, 0.28]) {
      k.ball(g, 0.22, k.mat(0xffffff), [x, 0.1, 0.59]);
      k.ball(g, 0.13, darkIron, [x, 0.09, 0.76]);
      k.ball(g, 0.25, gel, [x * 1.8, -0.46, 0.32]);
    }
    k.ball(g, 0.19, gel, [-0.25, 0.91, 0]);
    k.ball(g, 0.12, gel, [0.21, 1.14, 0]);
  } else if (kind === "tnt") {
    const red = k.mat(0xe31620, 0.48, 0, 0.16);
    for (const x of [-0.66, 0, 0.66]) k.tube(g, 0.34, 0.34, 1.84, red, [x, 0, 0]);
    for (const y of [-0.63, 0.63]) k.box(g, 2.08, 0.15, 0.78, darkIron, [0, y, 0]);
    k.box(g, 2.22, 1.04, 0.79, k.mat(0xffad00, 0.32, 0, 0.65), [0, 0, 0]);
    k.box(g, 2.1, 0.88, 0.8, k.mat(0xfff6d5), [0, 0, 0]);
    for (const x of [-0.64, 0.64]) {
      k.box(g, 0.52, 0.14, 0.06, darkIron, [x, 0.26, 0.42]);
      k.box(g, 0.15, 0.6, 0.06, darkIron, [x, -0.04, 0.42]);
    }
    for (const x of [-0.21, 0.21]) k.box(g, 0.13, 0.66, 0.06, darkIron, [x, 0, 0.42]);
    k.box(g, 0.13, 0.72, 0.06, darkIron, [0, 0, 0.42], [0, 0, 0.58]);
    k.tube(g, 0.06, 0.06, 0.55, darkIron, [0, 1.14, 0]);
    k.ball(g, 0.18, k.mat(0xffb400, 0.3, 0, 1.6), [0, 1.44, 0]);
  } else if (kind === "rocket") {
    k.tube(g, 0.54, 0.58, 0.46, darkIron, [0, -0.4, 0], [0, 0, 0], 12);
    k.tube(g, 0.56, 0.56, 0.1, bronze, [0, -0.32, 0], [0, 0, 0], 16);
    [[-0.22, 0.1, 0.14], [0.22, 0.06, -0.14], [0, -0.2, 0], [0.02, 0.22, 0]].forEach(([x, z, lean]) => {
      k.tube(g, 0.12, 0.12, 0.62, darkIron, [x, 0.12, z], [0, 0, lean], 10);
      k.add(g, new THREE.ConeGeometry(0.15, 0.3, 10), k.mat(0xff9820, 0.2, 0.2, 1.15), [x - lean * 0.42, 0.56, z], 1, [0, 0, lean]);
    });
  } else if (kind === "ice") {
    // Crystalline Frost Core Ward (replaces pink ice lolly popsicle!)
    const iceMat = k.mat(0x38e8ff, 0.1, 0.2, 1.25);
    k.add(g, new THREE.OctahedronGeometry(0.56, 0), iceMat, [0, 0.08, 0], [0.85, 1.35, 0.85]);
    k.add(g, new THREE.TorusGeometry(0.64, 0.055, 8, 22), darkIron, [0, 0.08, 0], 1, [Math.PI / 3, 0.4, 0]);
    k.add(g, new THREE.TorusGeometry(0.64, 0.055, 8, 22), bronze, [0, 0.08, 0], 1, [-Math.PI / 3, -0.4, 0]);
    for (const [x, y] of [[-0.45, 0.55], [0.48, 0.2], [-0.42, -0.3]]) {
      k.add(g, new THREE.OctahedronGeometry(0.13, 0), k.mat(0xb8f8ff, 0.08, 0.1, 1.3), [x, y, 0.12]);
    }
  } else {
    // Iron-banded Alchemical Magma Blast Orb (replaces googly-eyed tomato!)
    k.ball(g, 0.56, darkIron, [0, 0, 0]);
    k.add(g, new THREE.TorusGeometry(0.57, 0.06, 8, 22), bronze, [0, 0, 0], 1, [Math.PI / 2, 0, 0]);
    k.add(g, new THREE.TorusGeometry(0.57, 0.055, 8, 22), bronze, [0, 0, 0], 1, [0, Math.PI / 2, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.ball(g, 0.16, k.mat(0xff4218, 0.15, 0.1, 1.4), [Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48]);
    }
    k.tube(g, 0.1, 0.14, 0.22, bronze, [0, 0.56, 0], [0, 0, 0], 10);
    const wick = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0,.64,0),
      new THREE.Vector3(.12,1.27,0), new THREE.Vector3(.62,.85,0));
    k.add(g, new THREE.TubeGeometry(wick, 8, .065, 6), darkIron);
    const spark = k.mat(0xffb215, .15, .1, 2);
    k.ball(g, .16, spark, [.62,.85,0]);
    for (let i=0; i<7; i++) {
      const a=i*Math.PI*2/7;
      k.box(g,.045,.18,.045,spark,[.62+.26*Math.cos(a),.85+.26*Math.sin(a),0],[0,0,a-Math.PI/2]);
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
  const p = zombieParts("giant");
  const put = (to: THREE.Object3D, s: Parameters<typeof castSculpture>[0], colour: number, scale: number | readonly [number, number, number]) => {
    const m = castSculpture(s, colour);
    if (typeof scale === "number") m.scale.setScalar(scale);
    else m.scale.set(...scale);
    to.add(m);
    return m;
  };
  const both = (make: (s: number, i: number) => THREE.Group) => [make(-1, 0), make(1, 1)] as [THREE.Group, THREE.Group];
  const legs = both((s, i) => {
    const leg = new THREE.Group();
    leg.position.set(s * 0.46, 1.45, 0);
    put(leg, p.legs[i], trousers, [2.1, 1.32, 2.1]);
    body.add(leg);
    return leg;
  });
  put(body, p.torso, coat, 2.05).position.y = 1.45 - 1.1 * 2.05;
  for (let i = 0; i < 3; i++) k.ball(body, 0.09, k.mat(0xc8a24a, 0.3, 0.7), [0, 2.72 - i * 0.36, 0.86 + i * 0.07], [1, 1, 0.5]);
  const arms = both((s, i) => {
    const arm = new THREE.Group();
    arm.position.set(s * 0.88, 2.9, 0.3);
    put(arm, p.arms[i], coat, 1.75);
    body.add(arm);
    return arm;
  });
  const head = new THREE.Group();
  head.position.set(0, 3.86, 0.5);
  put(head, p.head, coat, 2.45);
  const face = new THREE.Group();
  faceDetails(k, face, GIANT);
  weld(face);
  face.scale.setScalar(2.45);
  head.add(face);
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
    k.ball(z.head, 0.8, k.mat(0xd8ceb0, 0.85), [0.03, 0.62, -0.12], [1.04, 0.4, 1.08], [-0.05, 0, -0.1]);
    k.ball(z.head, 0.56, k.mat(0x2a6a4a, 0.8), [0, 0.5, 0.52], [1, 0.12, 0.85], [0.22, 0, -0.05]);
    k.ball(z.head, 0.09, k.mat(0xb23b2b), [0.06, 0.94, -0.14]);
    // the club over his shoulder, and a ball the size of a melon
    const club = new THREE.Group();
    k.tube(club, 0.07, 0.07, 3.6, k.mat(0xc8d0da, 0.25, 0.9), [0, 1.1, 0]);
    k.tube(club, 0.12, 0.1, 0.9, k.mat(0x2a2a30, 0.9), [0, -0.4, 0]);
    k.box(club, 0.95, 0.5, 0.34, k.mat(0xdfe6ee, 0.2, 0.9), [0.4, 2.9, 0], [0, 0, 0.2]);
    club.position.set(-0.05, -0.36, 1.66);
    club.rotation.set(-0.35, 0.3, -0.3);
    z.arms[1].add(club);
    k.ball(z.arms[0], 0.36, k.mat(0xffffff, 0.35), [0, 0.16, 1.66]);
    wear(body, 0.2);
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
    k.ball(z.head, 0.76, k.mat(0xc89a28, 0.7), [0, 0.5, -0.12], [1.04, 0.68, 1.1]);
    k.ball(z.head, 0.5, k.mat(0xa87f1e, 0.7), [0, 0.5, 0.62], [1, 0.12, 0.8], [0.2, 0, 0]);
    man.scale.setScalar(0.72);
    man.position.set(0, 0.35, -0.55);
    body.add(man);
    k.add(body, new THREE.TorusGeometry(0.42, 0.07, 8, 20), dark, [0, 2.35, 0.55], 1, [1.0, 0, 0]);
    wear(body, 0.22);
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
    crown(k, z.head, 0.78, 0.66, 0xff2f5a);
    cape(k, body, 0xc4223c);
    const staff = new THREE.Group();
    k.tube(staff, 0.09, 0.09, 3.4, k.mat(0xffcf3a, 0.25, 0.85), [0, 0.3, 0]);
    k.ball(staff, 0.4, k.mat(0x6be03a, 0.2, 0, 0.8), [0, 2.2, 0]);
    staff.position.set(-0.05, -0.36, 1.68);
    z.arms[1].add(staff);
    wear(body, 0.16);
    return model(root, body, 1.8, 5.6, (t) => {
      walk(z.legs, z.arms, t);
      z.head.rotation.z = Math.sin(t * 1.9) * 0.09;
    });
  },

  emperor(k, root, body) {
    const z = giant(k, body, 0x1c1c2a, 0x101018);
    crown(k, z.head, 0.8, 0.7, 0x38e8ff);
    crown(k, z.head, 1.4, 0.42, 0xff3bd0);
    cape(k, body, 0xffb81e);
    for (const s of [-1, 1]) {
      k.ball(body, 0.6, k.mat(0xffcf3a, 0.22, 0.85, 0.1), [s * 1.0, 2.98, 0.25], [1, 0.55, 1]);
      for (let i = 0; i < 3; i++) k.add(body, new THREE.ConeGeometry(0.14, 0.6, 8), k.mat(0xffcf3a, 0.22, 0.85), [s * (0.86 + i * 0.26), 3.42 - i * 0.12, 0.25], 1, [0, 0, -s * i * 0.3]);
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
  k.add(body, new THREE.TorusGeometry(0.72, 0.17, 10, 26), k.mat(0xe8e0cc, 1), [0, 2.98, 0.2], [1, 0.95, 1], [Math.PI / 2 - 0.22, 0, 0]);
}

export function buildBoss(kind: BossKind): BossModel {
  return BUILD[kind](new Kit(), new THREE.Group(), new THREE.Group());
}
