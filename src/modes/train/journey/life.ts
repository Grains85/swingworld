// Trädgårdsäventyret: what is alive along the road besides the zombies. Small animals of each land that take to
// their heels when it bangs, the glowing spores that drift off the zombies, and the drops of sun one runs through.
import * as THREE from "three";
import { castShadows, Kit, weld } from "../../shared/figureKit";
import { makeCanvasTexture } from "../../../render/sky";
import { groundY, LEG, roadX, roadY, stopZ } from "./land";
import { LANDS, STOPS, type LandId } from "./story";

type Beast = "butterfly" | "crow" | "frog" | "penguin" | "crab" | "bat" | "sheep";
const HOME: Record<LandId, Beast> = { garden: "butterfly", pumpkins: "crow", mill: "butterfly", mushrooms: "frog", snow: "penguin", beach: "crab", mine: "bat", castle: "sheep" };
const FLIES: ReadonlySet<Beast> = new Set(["butterfly", "crow", "bat"]);

/** Faces +z. What is named `left` and `right` flaps. */
function model(kind: Beast): THREE.Group {
  const k = new Kit();
  const g = new THREE.Group();
  const eyes = (y: number, z: number, x: number, r: number) => {
    for (const s of [-1, 1]) {
      k.ball(g, r, k.mat(0xffffff, 0.2), [s * x, y, z]);
      k.ball(g, r * 0.55, k.mat(0x1a1420, 0.2), [s * x, y, z + r * 0.62]);
    }
  };
  const wing = (s: number, build: (w: THREE.Group) => void, x: number, y: number) => {
    const w = new THREE.Group();
    w.name = s < 0 ? "left" : "right";
    build(w);
    w.position.set(s * x, y, 0);
    g.add(w);
  };
  if (kind === "butterfly") {
    k.ball(g, 0.09, k.mat(0x3a2a3a, 0.7), [0, 0, 0], [0.7, 0.7, 2.4]);
    for (const s of [-1, 1]) wing(s, (w) => {
      k.ball(w, 0.36, k.mat(0xff8ac8, 0.6, 0, 0.25), [s * 0.34, 0, 0.13], [1, 0.05, 0.85]);
      k.ball(w, 0.25, k.mat(0xffd65a, 0.6, 0, 0.25), [s * 0.27, 0, -0.2], [1, 0.05, 0.9]);
    }, 0.03, 0);
  } else if (kind === "crow") {
    const c = k.mat(0x3a3850, 0.6);
    k.ball(g, 0.3, c, [0, 0, 0], [0.8, 0.8, 1.4]);
    k.ball(g, 0.2, c, [0, 0.18, 0.4]);
    k.add(g, new THREE.ConeGeometry(0.07, 0.28, 8), k.mat(0xf2a02c, 0.5), [0, 0.16, 0.68], 1, [Math.PI / 2, 0, 0]);
    eyes(0.25, 0.52, 0.09, 0.055);
    for (const s of [-1, 1]) wing(s, (w) => k.ball(w, 0.5, c, [s * 0.45, 0, -0.05], [1, 0.08, 0.5]), 0.16, 0.08);
  } else if (kind === "bat") {
    const c = k.mat(0x7a5a9a, 0.7);
    k.ball(g, 0.24, c, [0, 0, 0]);
    for (const s of [-1, 1]) k.add(g, new THREE.ConeGeometry(0.09, 0.26, 10), c, [s * 0.13, 0.26, 0], 1, [0, 0, -s * 0.25]);
    eyes(0.05, 0.19, 0.09, 0.07);
    for (const s of [-1, 1]) wing(s, (w) => {
      for (let i = 0; i < 3; i++) k.ball(w, 0.24, c, [s * (0.22 + i * 0.22), 0, -i * 0.04], [0.9, 0.07, 1 - i * 0.22]);
    }, 0.15, 0.03);
  } else if (kind === "frog") {
    const c = k.mat(0x6fc83a, 0.5);
    k.ball(g, 0.34, c, [0, 0.28, 0], [1, 0.75, 1.1]);
    k.ball(g, 0.28, k.mat(0xe4f0a0, 0.6), [0, 0.22, 0.12], [0.95, 0.65, 1]);
    for (const s of [-1, 1]) {
      k.ball(g, 0.17, c, [s * 0.32, 0.14, -0.14], [0.8, 0.9, 1.5]);
      k.ball(g, 0.12, c, [s * 0.16, 0.54, 0.18]);
      k.ball(g, 0.075, k.mat(0xffffff, 0.2), [s * 0.16, 0.56, 0.27]);
      k.ball(g, 0.04, k.mat(0x1a1420, 0.2), [s * 0.16, 0.56, 0.33]);
    }
  } else if (kind === "penguin") {
    k.ball(g, 0.36, k.mat(0x2f3f5a, 0.55), [0, 0.5, 0], [0.9, 1.3, 0.85]);
    k.ball(g, 0.3, k.mat(0xffffff, 0.7), [0, 0.44, 0.11], [0.82, 1.2, 0.8]);
    k.add(g, new THREE.ConeGeometry(0.08, 0.22, 8), k.mat(0xffa02c, 0.5), [0, 0.76, 0.36], 1, [Math.PI / 2, 0, 0]);
    k.add(g, new THREE.TorusGeometry(0.27, 0.07, 8, 18), k.mat(0xe0433a, 0.9), [0, 0.63, 0.02], 1, [Math.PI / 2, 0, 0]);
    eyes(0.84, 0.25, 0.1, 0.055);
    for (const s of [-1, 1]) {
      k.ball(g, 0.12, k.mat(0xffa02c, 0.6), [s * 0.14, 0.05, 0.12], [1, 0.4, 1.4]);
      wing(s, (w) => k.ball(w, 0.24, k.mat(0x2f3f5a, 0.55), [s * 0.07, -0.18, 0], [0.32, 1, 0.6]), 0.29, 0.66);
    }
  } else if (kind === "crab") {
    const c = k.mat(0xff6a4a, 0.4);
    k.ball(g, 0.34, c, [0, 0.26, 0], [1.25, 0.6, 0.9]);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) k.tube(g, 0.04, 0.03, 0.3, c, [s * 0.45, 0.13, -0.18 + i * 0.17], [0, 0, s * 0.7], 6);
      k.tube(g, 0.025, 0.025, 0.22, c, [s * 0.12, 0.5, 0.18], [0, 0, 0], 6);
      wing(s, (w) => k.ball(w, 0.16, c, [s * 0.12, 0.1, 0.28], [0.8, 0.7, 1.2]), 0.36, 0.3);
    }
    eyes(0.62, 0.18, 0.12, 0.075);
  } else {
    const wool = k.mat(0xffffff, 1);
    for (let i = 0; i < 9; i++) k.ball(g, 0.27, wool, [Math.cos(i * 2.4) * 0.24, 0.55 + Math.sin(i * 1.7) * 0.15, Math.sin(i * 2.4) * 0.36]);
    k.ball(g, 0.2, k.mat(0x4a4258, 0.7), [0, 0.72, 0.56], [0.85, 1, 1.1]);
    k.ball(g, 0.18, wool, [0, 0.9, 0.48]);
    eyes(0.78, 0.72, 0.09, 0.05);
    for (const s of [-1, 1]) {
      for (const z of [-0.24, 0.24]) k.tube(g, 0.055, 0.055, 0.34, k.mat(0x4a4258, 0.7), [s * 0.17, 0.17, z], [0, 0, 0], 8);
      k.ball(g, 0.09, k.mat(0x4a4258, 0.7), [s * 0.23, 0.76, 0.5], [1.4, 0.6, 0.7]);
    }
  }
  weld(g);
  for (const c of g.children) if (c.name) weld(c);
  castShadows(g);
  return g;
}

type Animal = { kind: Beast; group: THREE.Group; wings: THREE.Object3D[]; x: number; z: number; phase: number; fright: number; dir: number };

const DROPS = 6;
const SPORES = 40;

export class RoadLife {
  readonly group = new THREE.Group();
  private readonly moulds = new Map<Beast, THREE.Group>();
  private readonly animals: Animal[] = [];
  private readonly spores: { sprite: THREE.Sprite; age: number }[] = [];
  private readonly drops: THREE.InstancedMesh;
  private readonly taken: boolean[] = [];
  private nextSpore = 0;
  private clock = 0;
  private stop = 0;

  constructor() {
    const mote = makeCanvasTexture(64, (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.25, "rgba(200,255,150,0.8)");
      g.addColorStop(1, "rgba(120,220,60,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    });
    for (let i = 0; i < SPORES; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: mote, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      sprite.visible = false;
      this.group.add(sprite);
      this.spores.push({ sprite, age: 9 });
    }
    this.drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.22, 2), new THREE.MeshStandardMaterial({ color: 0xffc62e, emissive: 0xffa51e, emissiveIntensity: 0.9, roughness: 0.25 }), DROPS);
    this.drops.frustumCulled = false;
    this.group.add(this.drops);
  }

  /** The traveller has come to stop `n`: the animals here are this land's, and the way on is strewn with sun. */
  arrive(n: number): void {
    this.stop = n;
    for (let i = 0; i < DROPS; i++) this.taken[i] = n >= STOPS.length - 1;
    const kind = HOME[LANDS[STOPS[n].land].id];
    const z0 = stopZ(n);
    // those left behind go; new ones are met further on
    for (let i = this.animals.length - 1; i >= 0; i--) {
      if (this.animals[i].z < z0 - 4 && this.animals[i].fright <= 0) continue;
      this.group.remove(this.animals[i].group);
      this.animals.splice(i, 1);
    }
    for (let i = this.animals.length; i < 7; i++) {
      const z = z0 - 9 - ((i * 7.3 + n * 3.1) % 30);
      const side = (i + n) % 2 ? 1 : -1;
      const x = roadX(z) + side * (4.6 + ((i * 2.7 + n * 1.9) % 5));
      let m = this.moulds.get(kind);
      if (!m) this.moulds.set(kind, (m = model(kind)));
      const group = m.clone(true);
      group.scale.setScalar(kind === "sheep" ? 1.15 : 1);
      this.group.add(group);
      const wings = ["left", "right"].map((w) => group.getObjectByName(w)).filter((w): w is THREE.Object3D => w !== undefined);
      this.animals.push({ kind, group, wings, x, z, phase: i * 1.9 + n, fright: 0, dir: side });
    }
  }

  /** It banged at `at`: whoever is near runs, or flies up. */
  scare(at: THREE.Vector3, reach = 30): void {
    for (const a of this.animals) if (a.fright <= 0 && Math.hypot(a.x - at.x, a.z - at.z) < reach) a.fright = 2.6;
  }

  /** A spore comes loose from one of them. */
  breathe(from: () => THREE.Vector3 | null, dt: number): void {
    this.nextSpore -= dt;
    if (this.nextSpore > 0) return;
    this.nextSpore = 0.07;
    const at = from();
    const free = this.spores.find((z) => z.age > 2);
    if (!at || !free) return;
    free.age = 0;
    free.sprite.position.copy(at);
  }

  /** The traveller passes: returns how many drops were run through just now. */
  collect(z: number): THREE.Vector3[] {
    const got: THREE.Vector3[] = [];
    for (let i = 0; i < DROPS; i++) {
      const p = this.dropAt(i);
      if (this.taken[i] || z > p.z + 0.5) continue;
      this.taken[i] = true;
      got.push(p);
    }
    return got;
  }

  private dropAt(i: number): THREE.Vector3 {
    const z = stopZ(this.stop) - 4.6 - (i * (LEG - 6)) / (DROPS - 1);
    return new THREE.Vector3(roadX(z) + Math.sin(i * 1.4 + this.stop) * 0.7, roadY(z) + 1.0, z);
  }

  update(dt: number, dancing: boolean): void {
    this.clock += dt;
    const m = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < DROPS; i++) {
      const p = this.dropAt(i);
      p.y += Math.sin(this.clock * 3 + i) * 0.14;
      m.compose(p, turn.setFromAxisAngle(up, this.clock * 2 + i), new THREE.Vector3().setScalar(this.taken[i] ? 0.0001 : 1));
      this.drops.setMatrixAt(i, m);
    }
    this.drops.instanceMatrix.needsUpdate = true;

    for (const z of this.spores) {
      z.age += dt;
      z.sprite.visible = z.age < 1.9;
      if (!z.sprite.visible) continue;
      z.sprite.position.y += dt * 0.55;
      z.sprite.position.x += Math.sin(this.clock * 3 + z.sprite.id) * dt * 0.6;
      const s = 0.2 + 0.08 * Math.sin(z.age * 9);
      z.sprite.scale.set(s, s, 1);
      z.sprite.material.opacity = Math.min(1, z.age * 5) * Math.min(1, (1.9 - z.age) * 2);
    }

    for (const a of this.animals) {
      const t = this.clock + a.phase;
      const g = a.group;
      const flies = FLIES.has(a.kind);
      let lift = 0;
      if (a.fright > 0) {
        a.fright -= dt;
        a.x += a.dir * dt * (flies ? 7 : 5.5);
        a.z -= dt * 2.5;
        if (a.fright <= 0) a.dir *= -1; // (it comes back from the other side another time)
      }
      const scared = a.fright > 0;
      if (flies) {
        lift = (a.kind === "butterfly" ? 1.5 : 3.2) + Math.sin(t * 1.3) * 0.6 + (scared ? (2.6 - a.fright) * 2.2 : 0);
        const flap = Math.sin(t * (a.kind === "butterfly" ? 15 : scared ? 24 : 11)) * 0.85;
        a.wings.forEach((w, i) => (w.rotation.z = i ? flap : -flap));
      } else {
        // hop, waddle, scuttle
        const hop = a.kind === "frog" || a.kind === "sheep";
        const beat = dancing || scared ? 9 : hop ? 2.2 : 5;
        lift = Math.max(0, Math.sin(t * beat)) * (scared || dancing ? 0.7 : hop ? (a.kind === "sheep" ? 0.55 : 0.4) : 0.06);
        g.rotation.z = a.kind === "penguin" ? Math.sin(t * beat) * 0.14 : 0;
        a.wings.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * (scared || dancing ? 1.4 + Math.sin(t * 20) * 0.4 : Math.max(0, Math.sin(t * 1.7)) * 0.35)));
      }
      const dx = scared ? 0 : Math.sin(t * 0.6) * (flies ? 1.8 : 0.5);
      const dz = scared ? 0 : Math.cos(t * 0.47) * (flies ? 1.4 : 0.4);
      const x = a.x + dx;
      const z = a.z + dz;
      g.position.set(x, groundY(x, z) + lift, z);
      g.rotation.y = scared ? (a.dir * Math.PI) / 2 : flies ? Math.atan2(Math.cos(t * 0.6), -Math.sin(t * 0.47)) : Math.sin(t * 0.4) * 1.2 - a.dir * 0.6;
    }
  }
}
