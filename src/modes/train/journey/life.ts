// Trädgårdsäventyret: what is alive along the road besides the zombies. Small animals of each land that take to
// their heels when it bangs, the glowing spores that drift off the zombies, and the drops of sun one runs through.
import * as THREE from "three";
import { castShadows, Kit, weld } from "../../shared/figureKit";
import { makeCanvasTexture } from "../../../render/sky";
import { groundY, LEG, roadX, roadY, stopZ } from "./land";
import { LANDS, STOPS, type LandId } from "./story";

type Beast = "butterfly" | "moth" | "crow" | "gull" | "bat";
const HOME: Record<LandId, Beast> = { garden: "butterfly", pumpkins: "crow", mill: "butterfly", mushrooms: "moth", snow: "crow", beach: "gull", mine: "bat", castle: "crow" };
const LIGHT: ReadonlySet<Beast> = new Set(["butterfly", "moth"]);

/** Faces +z. What is named `left` and `right` flaps. */
function model(kind: Beast): THREE.Group {
  const k = new Kit();
  const g = new THREE.Group();
  /** Wings cut out of thin air: outlines from the shoulder out (x) and along the body (z, + is forwards). */
  const wings = (mats: readonly THREE.Material[], outlines: readonly (readonly (readonly [number, number])[])[], at: number, y: number) => {
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      w.name = s < 0 ? "left" : "right";
      outlines.forEach((line, i) => {
        const shape = new THREE.ShapeGeometry(new THREE.Shape(line.map(([x, z]) => new THREE.Vector2(x * s, z))));
        shape.rotateX(Math.PI / 2);
        k.add(w, shape, mats[i % mats.length], [0, i * 0.004, 0]);
      });
      w.position.set(s * at, y, 0);
      g.add(w);
    }
  };
  const thin = (color: number, glow = 0) => {
    const m = k.mat(color, 0.75, 0, glow);
    m.side = THREE.DoubleSide;
    return m;
  };
  if (kind === "butterfly" || kind === "moth") {
    const pale = kind === "moth";
    k.ball(g, 0.022, k.mat(0x1c1614, 0.8), [0, 0, 0], [0.8, 0.8, 3.4]);
    wings([thin(pale ? 0x6ab8a4 : 0x2a1c14, pale ? 0.5 : 0), thin(pale ? 0xb8e8d8 : 0xd87a22, pale ? 0.8 : 0)], [
      [[0, 0.05], [0.09, 0.13], [0.19, 0.14], [0.2, 0.06], [0.12, 0], [0.15, -0.09], [0.08, -0.14], [0, -0.03]],
      [[0.01, 0.045], [0.09, 0.115], [0.17, 0.12], [0.175, 0.07], [0.1, 0.005], [0.125, -0.08], [0.075, -0.115], [0.01, -0.025]],
    ], 0.01, 0.01);
  } else if (kind === "crow" || kind === "gull") {
    const [back, tip] = kind === "gull" ? [0xe6e8ea, 0x5a6068] : [0x15161b, 0x0c0d11];
    const c = k.mat(back, 0.55);
    k.ball(g, 0.13, c, [0, 0, 0], [0.85, 0.8, 2.1]);
    k.ball(g, 0.085, c, [0, 0.05, 0.29], [0.9, 0.9, 1.15]);
    k.add(g, new THREE.ConeGeometry(0.028, 0.14, 7), k.mat(kind === "gull" ? 0xd8a02c : 0x1c1c20, 0.5), [0, 0.04, 0.43], 1, [Math.PI / 2, 0, 0]);
    const tail = new THREE.ShapeGeometry(new THREE.Shape([[-0.05, -0.2], [0.05, -0.2], [0.11, -0.5], [0, -0.54], [-0.11, -0.5]].map(([x, z]) => new THREE.Vector2(x, z))));
    tail.rotateX(Math.PI / 2);
    k.add(g, tail, thin(tip), [0, 0.01, 0]);
    wings([thin(kind === "gull" ? 0xb4bcc4 : back), thin(tip)], [
      [[0, 0.13], [0.24, 0.17], [0.5, 0.09], [0.5, -0.12], [0.22, -0.17], [0, -0.15]],
      [[0.44, 0.1], [0.62, 0.03], [0.86, -0.12], [0.74, -0.12], [0.76, -0.19], [0.64, -0.16], [0.62, -0.22], [0.44, -0.15]],
    ], 0.07, 0.05);
  } else {
    const c = k.mat(0x2a2028, 0.85);
    k.ball(g, 0.08, c, [0, 0, 0], [0.9, 0.85, 1.5]);
    for (const s of [-1, 1]) k.add(g, new THREE.ConeGeometry(0.028, 0.09, 6), c, [s * 0.035, 0.09, 0.08], 1, [0, 0, -s * 0.2]);
    wings([thin(0x35252c)], [[[0, 0.07], [0.2, 0.15], [0.32, 0.08], [0.52, 0.0], [0.42, -0.06], [0.36, -0.14], [0.27, -0.07], [0.2, -0.15], [0.12, -0.07], [0, -0.1]]], 0.04, 0.02);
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
    this.drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.13, 2), new THREE.MeshStandardMaterial({ color: 0xffc62e, emissive: 0xffa51e, emissiveIntensity: 2.2, roughness: 0.3 }), DROPS);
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
      group.scale.setScalar(LIGHT.has(kind) ? 1.1 : 1.25);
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

  update(dt: number): void {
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
      const light = LIGHT.has(a.kind);
      if (a.fright > 0) {
        a.fright -= dt;
        a.x += a.dir * dt * (light ? 3 : 8);
        a.z -= dt * 2.5;
        if (a.fright <= 0) a.dir *= -1; // (it comes back from the other side another time)
      }
      const scared = a.fright > 0;
      const lift = (light ? 1.0 : 5.5) + Math.sin(t * 1.3) * (light ? 0.4 : 1) + (scared ? (2.6 - a.fright) * (light ? 1.4 : 2.8) : 0);
      // (birds beat their wings a few times and then glide)
      const glide = light || scared || a.kind === "bat" ? 1 : Math.max(0.08, Math.sin(t * 0.9));
      const flap = Math.sin(t * (light ? 17 : scared ? 19 : a.kind === "bat" ? 21 : 8)) * 0.8 * glide + 0.12;
      a.wings.forEach((w, i) => (w.rotation.z = i ? flap : -flap));
      // round and round over the same place, each its own way
      const ring = light ? 0.9 : 7;
      const pace = light ? 0.7 : 0.42;
      const dx = scared ? 0 : Math.sin(t * pace) * ring;
      const dz = scared ? 0 : Math.cos(t * pace) * ring * 0.7;
      const x = a.x + dx;
      const z = a.z + dz;
      g.position.set(x, groundY(x, z) + lift, z);
      g.rotation.y = scared ? (a.dir * Math.PI) / 2 : Math.atan2(Math.cos(t * pace), -Math.sin(t * pace) * 0.7);
      g.rotation.z = scared || light ? 0 : 0.3;
    }
  }
}
