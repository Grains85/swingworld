
import { batch, Impacts, type Impact } from "./Impacts";
import * as THREE from "three";
import { BombBlast } from "../shared/bombBlast";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function robotGeometry(distant = false, reduced = false, face = false) {
  const parts: THREE.BufferGeometry[] = [];
  function addPart(
    part: THREE.BufferGeometry,
    color: number,
    light = 1,
  ) {
    // Retain vertex reuse across thousands of instances. The octahedra
    // have split faces, so give those a sequential index for the merge.
    if (!part.index) part.setIndex(Array.from({ length: part.attributes.position.count }, (_, i) => i));
    if (!part.attributes.normal) part.computeVertexNormals();
    if (!part.attributes.uv) {
      const uvs = new Float32Array(part.attributes.position.count * 2);
      part.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    }
    const tint = new THREE.Color(color).multiplyScalar(light);
    const colors = new THREE.BufferAttribute(
      new Float32Array(part.attributes.position.count * 3),
      3,
    );
    for (let i = 0; i < colors.count; i++) {
      colors.setXYZ(i, tint.r, tint.g, tint.b);
    }
    part.setAttribute("color", colors);
    parts.push(part);
  }

  // Keep the helmets, glowing visors and orange shoulders readable at
  // distance without drawing thousands of articulated near-field meshes.
  if (reduced) {
    // At very low frame rates keep every distant robot, its visor and shoulders.
    addPart(new THREE.BoxGeometry(.8, 1.4, .58).translate(0, -.12, 0), 0x557fb3);
    // Distant trim sits on the front face. Keep the solid body when robots tumble.
    addPart(new THREE.PlaneGeometry(1.23, .23).translate(0, .04, .30), 0xff8e2b);
    addPart(new THREE.PlaneGeometry(.63, .14).translate(0, .38, .31), 0xffc33a, 2.4);
    return mergeGeometries(parts, false);
  }
  if (distant) {
    addPart(new THREE.SphereGeometry(.38, 6, 4).scale(1, .84, 1).translate(0, .42, 0), 0x5f7da3);
    if (face) {
      addPart(new THREE.PlaneGeometry(.58,.2).translate(0,.39,.38), 0x071325);
      for (const side of [-1, 1])
        addPart(new THREE.PlaneGeometry(.17,.082).rotateZ(side*.36).translate(side*.14,.39,.39), 0xffb028,3);
    } else addPart(new THREE.BoxGeometry(.56, .11, .12).translate(0, .35, .34), 0xffc33a, 2.4);
    addPart(new THREE.BoxGeometry(.72, .64, .62).translate(0, -.16, 0), 0x2a4263);
    addPart(new THREE.BoxGeometry(.22, .21, .1).translate(0, -.12, .32), 0xff6e1a, 2);
    for (const side of [-1, 1]) {
      addPart(new THREE.OctahedronGeometry(.245).translate(side * .52, .04, 0), 0xff8e2b);
      addPart(new THREE.BoxGeometry(.22, .4, .3).translate(side * .21, -.64, 0), 0x263854);
    }
    return mergeGeometries(parts, false);
  }

  // Sculpted domed helmet + obsidian visor + twin HDR glowing optical sensors
  addPart(new THREE.SphereGeometry(0.36, 10, 8).scale(1.12, 0.88, 1.02).translate(0, 0.42, 0), 0x5f7da3);
  addPart(new THREE.CylinderGeometry(0.36, 0.34, 0.24, 10).scale(1.1, 1, 0.98).translate(0, 0.32, 0.04), 0x131d33);
  // Curved LED eyes and a dark faceplate share the instanced body draw.
  addPart(new THREE.SphereGeometry(.38, 10, 6).scale(1, .53, .41).translate(0, .39, .28), 0x04112b);
  for (const side of [-1, 1]) {
    addPart(new THREE.BoxGeometry(.152, .078, .032).rotateZ(side*.36)
      .translate(.145 * side, .39, .44), 0xffac20, 3.8);
  }
  // Head crest antenna fin
  addPart(new THREE.SphereGeometry(.085, 8, 5).translate(0, .8, -.04), 0xff8c2b, 1.4);

  // Articulated neck & tapered armored torso
  addPart(new THREE.CylinderGeometry(0.14, 0.18, 0.16, 8).translate(0, 0.12, 0), 0x26354d);
  addPart(new THREE.CylinderGeometry(0.42, 0.28, 0.58, 8).scale(1.12, 1, 0.86).translate(0, -0.18, 0), 0x2a4263);
  // Beveled chest plate & glowing HDR arc reactor
  addPart(new THREE.BoxGeometry(0.58, 0.34, 0.22).translate(0, -0.12, 0.24), 0x4e7096);
  addPart(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 10).rotateX(Math.PI / 2).translate(0, -0.12, 0.35), 0xff6e1a, 2.0);
  // Rear thruster pack
  addPart(new THREE.BoxGeometry(0.44, 0.38, 0.22).translate(0, -0.14, -0.32), 0x24344d);

  // Shoulders, pauldrons, articulated arms & legs
  for (const s of [-1, 1]) {
    // Pauldron dome
    addPart(new THREE.SphereGeometry(0.2, 8, 6).scale(1.05, 0.9, 1.05).translate(s * 0.52, 0.04, 0), 0xff8e2b);
    // Upper arm + forearm gauntlet
    addPart(new THREE.CylinderGeometry(0.11, 0.09, 0.34, 7).rotateZ(s * 0.16).translate(s * 0.56, -0.18, 0.02), 0x2d4261);
    addPart(new THREE.CylinderGeometry(0.12, 0.1, 0.28, 7).rotateX(0.35).translate(s * 0.58, -0.38, 0.12), 0x6785a8);
    // Hip & leg strut + armored boot
    addPart(new THREE.CylinderGeometry(0.13, 0.11, 0.38, 7).translate(s * 0.21, -0.62, 0), 0x263854);
    addPart(new THREE.BoxGeometry(0.26, 0.16, 0.42).translate(s * 0.21, -0.78, 0.06), 0x1a263b);
  }
  return mergeGeometries(parts, false);
}

export class Swarm {
  private makeBody(software: boolean) {
    const geometry = robotGeometry(software, false, software);
    geometry.setAttribute("kidsSide", new THREE.InstancedBufferAttribute(new Float32Array(7600), 1));
    return batch(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.38, roughness: 0.39 }), 7600);
  }
  readonly bots: ReturnType<Swarm["makeBody"]>;
  readonly distant: Swarm["bots"];
  private detailRadius = 36;
  setReducedDetail(reduced: boolean) {
    const radius = reduced ? 12 : 36;
    if (this.useTrainLayout || this.detailRadius === radius) return;
    this.detailRadius = radius;
    const previous = this.distant.geometry;
    this.distant.geometry = robotGeometry(true, reduced);
    previous.dispose();
    this.update(0);
  }
  readonly eye = new THREE.Vector3();
  readonly effects = new Impacts();
  readonly bomb = new BombBlast();
  private impact: Impact = "ice";
  private readonly actors = Array.from({ length: 7600 }, () => ({
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    life: 0,
    delay: 0,
    spin: 0,
    blown: false,
    ks: 1,
    shown: false,
  }));
  waveRadius = 0;
  private vortexScale = 1;
  private vortexRelease = false;
  private size = 0;
  useTrainLayout = false;
  private readonly dummy = new THREE.Object3D();
  private readonly nearest = new THREE.Vector3();
  private readonly line = new THREE.Line3();

  /** Robotfältet kids layout: a queue with one active robot in front and at most five visible. */
  kidsLayout = false;
  kidsSnap = true;
  /** Kids: while the celebration plays, the queue holds still so the next robot does not step forward yet. */
  kidsHold = false;
  private kidsShotHit = false;
  private kidsHeroInstance = -1;
  private kidsFlyerInstance = -1;
  private readonly kidsSlots = Array.from({ length: 5 }, () => ({ x: 0, z: 0, scale: 2 }));
  private readonly kidsColor = new THREE.Color();

  setKidsSlots(slots: readonly { x: number; z: number; scale: number }[]): void {
    slots.forEach((s, i) => Object.assign(this.kidsSlots[i], s));
  }

  private kidsAlive() {
    return this.actors.slice(0, this.size).filter((a) => a.life === 0);
  }

  private kidsVisible() {
    return this.kidsAlive().filter((a) => a.shown);
  }

  kidsActive(): THREE.Vector3 | null {
    return this.kidsLayout ? (this.kidsVisible()[0]?.pos ?? null) : null;
  }
  kidsActiveScale(): number {
    return this.kidsLayout ? (this.kidsVisible()[0]?.ks ?? 1) : 1;
  }
  /** After a hit, the next robot only becomes the target once it has reached the middle. */
  kidsShotPendingCentre(): boolean {
    if (!this.kidsLayout || !this.kidsShotHit) return false;
    const a = this.kidsVisible()[0];
    const slot = this.kidsSlots[0];
    if (!a) return true;
    return Math.hypot(a.pos.x - slot.x, a.pos.z - slot.z) > 1.5;
  }
  /** Kids: the robot that was hit and is flying, if any. */
  kidsFlyer(): { pos: THREE.Vector3; scale: number } | null {
    if (!this.kidsLayout) return null;
    for (let i = 0; i < this.size; i++) if (this.actors[i].life > 0) return { pos: this.actors[i].pos, scale: this.actors[i].ks };
    return null;
  }

  /** Kids: replace the drawn instance by the separate rounded toy model; the logical robot stays where it is. */
  hideKidsInstance(which: "hero" | "flyer", at?: THREE.Vector3): void {
    if (!this.kidsLayout) return;
    const n = which === "hero" ? this.kidsHeroInstance : this.kidsFlyerInstance;
    if (n < 0 || n >= this.bots.count) return;
    const m = new THREE.Matrix4();
    if (which === "flyer" && at) {
      // write the moved position to the drawn instance, then let the cheer model stand in for it
      const f = this.kidsFlyer();
      if (f) {
        m.compose(at, new THREE.Quaternion(), new THREE.Vector3().setScalar(f.scale));
        this.bots.setMatrixAt(n, m);
      }
    }
    m.makeScale(0, 0, 0);
    this.bots.setMatrixAt(n, m);
    this.bots.instanceMatrix.needsUpdate = true;
  }

  kidsRobots(): { pos: THREE.Vector3; scale: number }[] {
    return this.kidsVisible().map((a) => ({ pos: a.pos, scale: a.ks }));
  }

  constructor(software = false) {
    this.bots = this.makeBody(software);
    this.distant = batch(robotGeometry(true), this.bots.material, 7600);
    // robots collide with the ball: they are game targets, not scenery without collision
    this.bots.userData.clickTarget = true;
    this.distant.userData.clickTarget = true;
  }

  reset(z: number, impact: Impact) {
    this.vortexScale = 1;
    this.vortexRelease = false;
    for (let i=0; i<this.size; ++i) this.actors[i].delay = 0;
    this.size = 0;
    if (!this.kidsLayout && this.bots.instanceColor) {
      for (let i = 0; i < 32; i++) this.bots.setColorAt(i, this.kidsColor.setRGB(1, 1, 1));
      this.bots.instanceColor.needsUpdate = true;
    }
    if (this.kidsLayout) {
      this.kidsSnap = true;
      this.kidsHold = false;
      this.kidsShotHit = false;
      for (let i = 0; i < 10; i++) {
        const a = this.actors[this.size++];
        const slot = this.kidsSlots[Math.min(i, 4)];
        a.pos.set(slot.x, 0.86 * slot.scale, slot.z || z - 9);
        a.ks = slot.scale;
        a.shown = i < 5;
        a.life = 0;
        a.blown = false;
        a.spin = 0;
      }
      this.update(0);
      return;
    }
    this.impact = impact;
    this.effects.reset(impact);
    this.bomb.clear();
    // Arc-shaped ranks give straight and angled shots comparable density.
    for (let row = 0; row < 81; row++) {
      const depth = 4 + row * 1.2;
      const spacing = 1.42 / depth;
      const offset = (row * 0.618034) % 1;
      const width = Math.ceil(1.17 / spacing);
      for (let i = -width; i <= width; i++) {
        const angle = (i + offset) * spacing;
        const a = this.actors[this.size++];
        a.pos.set(Math.sin(angle) * depth, 0.82, z - Math.cos(angle) * depth);
        a.life = 0;
        a.blown = false;
        a.spin = -angle;
      }
    }
    this.update(0);
  }

  sweep(from: THREE.Vector3, to: THREE.Vector3, lift: number) {
    // Only the narrow lane around the ball counts. Flying ranks rise to
    // intercept lofted shots, so a hit takes place at ball height.
    const radius = 1.86;
    this.line.set(from, to);
    let hits = 0;
    if (this.kidsLayout) {
      // one shot takes one robot: once the active robot is struck, the rest of the shot hits nothing
      if (this.kidsShotHit) return 0;
      for (const a of this.kidsVisible()) {
        const sx = to.x - from.x, sz = to.z - from.z;
        const len = sx * sx + sz * sz;
        const t = len > 0 ? THREE.MathUtils.clamp(((a.pos.x - from.x) * sx + (a.pos.z - from.z) * sz) / len, 0, 1) : 0;
        if (Math.hypot(a.pos.x - (from.x + sx * t), a.pos.z - (from.z + sz * t)) > Math.max(1.2, a.ks * 0.72)) continue;
        this.knockKids(a);
        hits++;
        break;
      }
      return hits;
    }
    for (let i = 0; i < this.size; i++) {
      const a = this.actors[i];
      if (a.life !== 0) continue;
      const dx = a.pos.x - to.x,
        dz = a.pos.z - to.z;
      const gapSq = dx * dx + dz * dz;
      if (gapSq > 144) {
        a.pos.y = 0.82;
        continue;
      }
      const reach = 1 - THREE.MathUtils.smoothstep(Math.sqrt(gapSq), 2, 12);
      a.pos.y = 0.82 + Math.max(0, to.y - 0.82) * reach;
      this.line.closestPointToPoint(a.pos, true, this.nearest);
      const distance = this.nearest.distanceTo(a.pos);
      if (distance > radius) continue;
      hits++;
      if (this.impact === "ice") {
        a.life = 0.18 + Math.random() * 0.09;
        a.vel.subVectors(to, from).normalize().multiplyScalar(5);
        a.vel.x += Math.sign(dx) * 3;
        a.vel.y = 2;
        continue;
      }
      this.effects.burst(a.pos);
      if (this.impact === "spikes") {
        a.life = -1;
        continue;
      }
      a.life =
        this.impact === "fire"
          ? 0.19 + Math.random() * 0.12
          : 0.52 + Math.random() * 0.18;
      a.spin = (Math.random() > 0.5 ? 1 : -1) * (6 + Math.random() * 9);
      a.vel
        .subVectors(a.pos, this.nearest)
        .normalize()
        .multiplyScalar(7 + Math.random() * 11);
      a.vel.y = lift * (1.3 - (0.6 * distance) / radius) + Math.random() * 6;
      a.vel.x += this.line.end.x - this.line.start.x;
      a.vel.z -= 3;
      if (this.impact === "water") a.vel.multiplyScalar(0.62);
    }
    return hits;
  }

  /**
   * The ball blows up where it stopped: every robot near it is thrown outwards. Hands back how many.
   * `eye`: the camera, so that no robot is left standing or thrown right in front of it.
   */
  private knockKids(a: (typeof this.actors)[number]): void {
    a.blown = true;
    a.life = 2.4;
    // the struck robot is lifted straight up and held there, tilting about 18 degrees
    a.spin = 0.35;
    a.vel.set(0, 0, 0);
    a.pos.y += 0.01;
    this.kidsHold = true;
    this.kidsShotHit = true;
  }

  landKids(at: THREE.Vector3) {
      const near = this.kidsVisible()
        .filter((a) => Math.hypot(a.pos.x - at.x, a.pos.z - at.z) < Math.max(1.8, a.ks * 0.9))
        .sort((a, b) => Math.hypot(a.pos.x - at.x, a.pos.z - at.z) - Math.hypot(b.pos.x - at.x, b.pos.z - at.z))[0];
      if (this.kidsShotHit) return 0;
      if (near) { this.knockKids(near); return 1; }
      return 0;
  }

  // Contract and rotate only unscored targets. Using ratios of the
  // easing curve keeps the final radius independent of the frame rate.
  pullIntoVortex(at: THREE.Vector3, from: number, to: number) {
    const radius = (t: number) => 1 - .995 * t * t;
    // Shrink the converging ranks into the core before throwing them back out.
    this.vortexScale = 1 - .94 * THREE.MathUtils.smoothstep(to, .55, 1);
    const lift = Math.sin(Math.PI * to);
    const scale = radius(to) / radius(from);
    const angle = 5 * (to * to - from * from);
    const c = Math.cos(angle) * scale, s = Math.sin(angle) * scale;
    for (let i = 0; i < this.size; i++) {
      const a = this.actors[i];
      if (a.life !== 0) continue;
      const x = a.pos.x - at.x, z = a.pos.z - at.z;
      a.pos.set(at.x + c*x - s*z, .82 + (2 + i%7) * lift, at.z + s*x + c*z);
      a.spin += angle;
    }
  }

  // A swept cylinder, so even a long frame cannot skip a rank.
  rainbowSweep(from: THREE.Vector3, to: THREE.Vector3, dir: THREE.Vector3) {
    const len=(to.x-from.x)*dir.x+(to.z-from.z)*dir.z;
    let hits=0;
    for(let i=0;i<this.size;i++) {
      const a=this.actors[i];
      if(a.life!==0) continue;
      const x=a.pos.x-from.x, z=a.pos.z-from.z;
      const along=x*dir.x+z*dir.z;
      const side=z*dir.x-x*dir.z;
      const off=along-THREE.MathUtils.clamp(along,0,len);
      if(side*side+off*off>36) continue;
      hits++;
      const spin=side<0?-1:1;
      a.blown=true;
      a.delay=0;
      a.life=1.35;
      a.spin=spin*9;
      a.vel.set(6*dir.x-14*spin*dir.z, 20-Math.abs(side), 6*dir.z+14*spin*dir.x);
    }
    return hits;
  }

  blast(at: THREE.Vector3, eye: THREE.Vector3, radius = 11, vortex = false) {
    if (this.kidsLayout) {
      // Child formations are screen-spaced, so take the nearest two
      // neighbours for a local blast and the whole visible rank for TNT.
      const distance = (a: (typeof this.actors)[number]) => Math.hypot(a.pos.x - at.x, a.pos.z - at.z);
      const targets = this.kidsVisible().sort((a,b) => distance(a) - distance(b))
        .slice(0, Number.isFinite(radius) ? 2 : 5);
      for (const a of targets) this.knockKids(a);
      return targets.length;
    }
    this.bomb.explode(new THREE.Vector3(at.x, Math.max(0.8, at.y), at.z), vortex ? 1.65 : Number.isFinite(radius) ? .75 : 4);
    this.effects.debris(at);
    // Score the shot once. Let the ring pick up each rank in turn.
    this.waveRadius = 0;
    this.vortexRelease = vortex;
    // Only TNT propagates across the field. The vortex releases all ranks at once.
    if (!vortex && !Number.isFinite(radius)) {
      for (let i=0; i<this.size; ++i) {
        const a = this.actors[i];
        if (a.life === 0)
          this.waveRadius = Math.max(this.waveRadius, Math.hypot(a.pos.x-at.x, a.pos.z-at.z));
      }
    }
    let hits = 0;
    for (let i = 0; i < this.size; i++) {
      const a = this.actors[i];
      if (a.life !== 0) continue;
      const dx = a.pos.x - at.x;
      const dz = a.pos.z - at.z;
      const d = Math.hypot(dx, dz);
      const inTheWay = a.pos.distanceTo(eye) < 5;
      if (d > radius) {
        if (inTheWay) a.life = -1;
        continue;
      }
      hits++;
      a.blown = true;
      if (vortex) {
        // The hole consumes the ranks. Eject a sparse spiral of wrecks
        // so the flash stays visible even when 7,101 robots converge.
        a.delay = 0;
        if (hits % 32 !== 0) {
          a.life = -1;
          continue;
        }
        const angle = (hits / 32) * 2.39996323;
        const out = 12 + Math.random() * 26;
        a.life = .9 + Math.random() * .6;
        a.spin = (Math.random() - .5) * 26;
        a.vel.set(Math.cos(angle)*out, 8 + Math.random()*24, Math.sin(angle)*out);
        continue;
      }
      const near = 1 - d / radius;
      const out = 9 + near * 13 + Math.random() * 5;
      a.delay = this.waveRadius ? .9 * d / this.waveRadius : 0;
      a.life = this.waveRadius ? .48 + Math.random() * .24 : inTheWay ? -1 : .9 + Math.random() * .6;
      a.spin = (Math.random() > 0.5 ? 1 : -1) * (5 + Math.random() * 8);
      const lift = 9 + near * 13 + Math.random() * 5;
      a.vel.set((dx / (d || 1)) * out, lift, (dz / (d || 1)) * out * (dz > 0 ? 0.25 : 1));
    }
    return hits;
  }

  private updateKids(dt: number): void {
    const d = this.dummy;
    this.effects.shells.count = 0;
    for (let i = 0; i < this.size; i++) {
      const a = this.actors[i];
      if (a.life > 0) {
        a.pos.addScaledVector(a.vel, dt);
        if (this.kidsLayout) {
          // rise about 2.6 m over the first half second, then hover, tilted
          const t = Math.min(1, (2.4 - a.life) / 0.45);
          a.pos.y += (2 * 1.55 / 0.45) * (1 - t) * dt;
        } else a.vel.y -= 24 * dt;
        a.life -= dt;
        if (a.life <= 0) a.life = -1;
      }
    }
    const alive = this.kidsAlive();
    let flying = 0;
    for (let i = 0; i < this.size; i++) if (this.actors[i].life > 0) flying++;
    let standing = alive.filter((a) => a.shown).length;
    for (const a of alive) {
      if (this.kidsHold) break;
      if (standing + flying >= 5) break;
      if (!a.shown) {
        const slot = this.kidsSlots[Math.min(standing, 4)];
        a.shown = true;
        a.ks = slot.scale;
        a.pos.set(slot.x, 0.86 * slot.scale, slot.z);
        standing++;
      }
    }
    const shown = alive.filter((a) => a.shown);
    const ease = this.kidsHold ? 0 : this.kidsSnap ? 1 : dt > 0 ? 1 - Math.exp(-dt * 5.5) : 0;
    this.kidsSnap = false;
    let n = 0;
    this.kidsHeroInstance = -1;
    this.kidsFlyerInstance = -1;
    const draw = (a: (typeof this.actors)[number], active: boolean) => {
      if (a.life > 0) {
        d.position.copy(a.pos);
        d.rotation.set(0, 0, 0.31 * Math.min(1, (2.4 - a.life) * 3));
      } else {
        a.pos.y = 0.86 * a.ks;
        d.position.copy(a.pos);
        d.rotation.set(0, 0, 0);
      }
      d.scale.setScalar(a.ks);
      d.updateMatrix();
      this.bots.setMatrixAt(n, d.matrix);
      if (a.life > 0) this.kidsColor.setRGB(1.25, 1.25, 1.25);
      else if (active) this.kidsColor.setRGB(1.25, 1.25, 1.25);
      else if (this.kidsHold) this.kidsColor.setRGB(0.55, 0.56, 0.53);
      else this.kidsColor.setRGB(0.78, 0.8, 0.76);
      this.bots.setColorAt(n, this.kidsColor);
      const side = this.bots.geometry.getAttribute("kidsSide") as THREE.InstancedBufferAttribute;
      side.setX(n, !active && a.life <= 0 ? 1 : 0);
      if (active) this.kidsHeroInstance = n;
      if (a.life > 0) this.kidsFlyerInstance = n;
      n++;
    };
    shown.forEach((a, i) => {
      const slot = this.kidsSlots[Math.min(i, 4)];
      a.pos.x += (slot.x - a.pos.x) * ease;
      a.pos.z += (slot.z - a.pos.z) * ease;
      a.ks += (slot.scale - a.ks) * ease;
      if (n < 5) draw(a, i === 0);
    });
    for (let i = 0; i < this.size && n < 5; i++) if (this.actors[i].life > 0) draw(this.actors[i], false);
    this.bots.count = n;
    this.bots.geometry.getAttribute("kidsSide").needsUpdate = true;
    this.bots.instanceMatrix.needsUpdate = true;
    if (this.bots.instanceColor) this.bots.instanceColor.needsUpdate = true;
    this.effects.update(dt);
    this.bomb.update(dt);
  }

  private readonly frustum = new THREE.Frustum();
  private readonly clip = new THREE.Matrix4();
  private readonly bounds = new THREE.Sphere(new THREE.Vector3(), 2);

  update(dt: number, deferDraw = false) {
    if (this.kidsLayout) { this.updateKids(dt); return; }
    if (this.vortexRelease) {
      this.vortexScale = Math.min(1, this.vortexScale + dt * 3);
      if (this.vortexScale === 1) this.vortexRelease = false;
    }
    this.effects.shells.count = 0;
    for (let i = 0; i < this.size; i++) {
      const a = this.actors[i];
      if (a.life < 0) continue;
      if (a.life === 0 && a.pos.y > 0.82)
        a.pos.y = Math.max(0.82, a.pos.y - dt * 4);
      const step = Math.max(0, dt - a.delay);
      a.delay = Math.max(0, a.delay - dt);
      if (a.life > 0 && !a.delay) {
        a.pos.addScaledVector(a.vel, step);
        const ice = this.impact === "ice" && !a.blown;
        if (!ice) a.vel.y -= 24 * step;
        a.life -= step;
        if (a.life <= 0 || a.pos.y < 0.3) {
          if (ice) this.effects.burst(a.pos);
          a.life = -1;
          continue;
        }
        if (ice) this.effects.freeze(a.pos, a.life);
      }
    }
    if (!deferDraw) this.prepareDraw();
    this.effects.update(dt);
    this.bomb.update(dt);
  }

  // Slow renderers can advance multiple simulation ticks per draw. Keep
  // all agents in the simulation, pack only visible instances once per draw.
  prepareDraw(camera?: THREE.Camera) {
    if (this.kidsLayout) return;
    if (camera) {
      camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    const d = this.dummy;
    let n = 0, far = 0;
    d.scale.setScalar(this.vortexScale);
    for (let i = 0; i < this.size; i++) {
      const a = this.actors[i];
      if (a.life < 0) continue;
      if (camera && !this.frustum.intersectsSphere(this.bounds.set(a.pos, 2))) continue;
      if (a.life > 0 && !a.delay && !(this.impact === "ice" && !a.blown))
        d.rotation.set(a.life * a.spin, a.spin, a.life * 8);
      else d.rotation.set(0, a.delay ? 0 : a.spin, 0);
      d.position.copy(a.pos);
      d.updateMatrix();
      if (!this.useTrainLayout && a.pos.distanceToSquared(this.eye) > this.detailRadius ** 2)
        this.distant.setMatrixAt(far++, d.matrix);
      else this.bots.setMatrixAt(n++, d.matrix);
    }
    this.distant.count = far;
    this.distant.instanceMatrix.needsUpdate = true;
    this.distant.boundingSphere = this.bots.boundingSphere = null;
    this.bots.count = n;
    this.bots.instanceMatrix.needsUpdate = true;
  }
}
