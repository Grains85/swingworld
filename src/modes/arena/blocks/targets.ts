/**
 * The things to do in Block Chaos that are not buildings: balloons to pop, rings to fly through, a
 * bullseye to land on, a gold cart to catch, dominoes to topple and a line to hit past. One class
 * holds whichever is being played: it draws it, moves it, and tells what a ball did to it.
 *
 * All of them are kind to a ball that only rolls: a balloon's string and a ring's lower half reach
 * the ground, and everything grows a little with every miss (help), so none can be stuck at.
 */
import * as THREE from "three";
import type { TargetKind } from "./challenges";
import { targetDistance } from "./challenges";

export type TargetEvent = { x: number; y: number; z: number; kind: "pop" | "ring" | "land" | "cart" | "topple" | "line" };

type Thing = {
  /** Along the way from the tee, and to the right of it. */
  along: number;
  side: number;
  y: number;
  done: boolean;
  group: THREE.Group;
  /** Seconds since it was hit (what falls, falls by it). */
  age: number;
  /** Seconds until its turn to fall (the dominoes). */
  wait: number;
};

const COLOURS = [0xff4a4a, 0xffd21f, 0x3aa0ff, 0x5be04a, 0xff7ad9];

export type TargetPlace = { x: number; y: number; z: number; yaw: number };

export class TargetSet {
  readonly group = new THREE.Group();
  readonly kind: TargetKind;
  readonly total: number;
  private readonly place: TargetPlace;
  private readonly kids: boolean;
  private readonly groundAt: (x: number, z: number) => number;
  private readonly things: Thing[] = [];
  private readonly events: TargetEvent[] = [];
  /** 1, and more with every miss. */
  private easier = 1;
  private clock = 0;
  private cartHits = 0;
  private cartSide = 0;
  private cartDir = 1;
  /** How far the last ball got along the way, and where it first came down (null: it has not). */
  private reached = 0;
  private landed: number | null = null;
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly materials: THREE.Material[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [this.box];
  private readonly ux: number;
  private readonly uz: number;

  constructor(
    kind: TargetKind,
    count: number,
    place: TargetPlace,
    kids: boolean,
    groundAt: (x: number, z: number) => number,
  ) {
    this.kind = kind;
    this.place = place;
    this.kids = kids;
    this.groundAt = groundAt;
    this.ux = Math.sin(place.yaw);
    this.uz = -Math.cos(place.yaw);
    const d = targetDistance(kind, kids);
    this.total = count;
    if (kind === "balloons") this.buildBalloons(count, d);
    else if (kind === "rings") this.buildRings(count, d);
    else if (kind === "bullseye") this.buildBullseye(d);
    else if (kind === "cart") this.buildCart(d);
    else if (kind === "domino") this.buildDominoes(count, d);
    else this.buildLine(d);
    this.layOut();
  }

  // --- where things are ---------------------------------------------------------------------------

  private at(along: number, side: number): { x: number; z: number } {
    return { x: this.place.x + this.ux * along - this.uz * side, z: this.place.z + this.uz * along + this.ux * side };
  }

  private local(x: number, z: number): { along: number; side: number } {
    const dx = x - this.place.x;
    const dz = z - this.place.z;
    return { along: dx * this.ux + dz * this.uz, side: -dx * this.uz + dz * this.ux };
  }

  /** Balls' worth of hits still to be made. */
  get remaining(): number {
    if (this.kind === "cart") return this.total - this.cartHits;
    if (this.kind === "domino") return this.rowsLeft();
    return this.things.filter((t) => !t.done).length;
  }

  private rowsLeft(): number {
    const rows = new Set<number>();
    for (const t of this.things) if (!t.done) rows.add(t.along);
    return rows.size;
  }

  /** The next thing to go for: where the arrow stands and the aim is laid. */
  next(): { x: number; z: number; topY: number } {
    let best: Thing | null = null;
    for (const t of this.things) {
      if (t.done) continue;
      if (!best || t.along < best.along - 0.5 || (Math.abs(t.along - best.along) <= 0.5 && Math.abs(t.side) < Math.abs(best.side))) best = t;
    }
    const along = best?.along ?? targetDistance(this.kind, this.kids);
    const side = this.kind === "cart" ? 0 : (best?.side ?? 0);
    const p = this.at(along, side);
    return { x: p.x, z: p.z, topY: (best?.y ?? this.groundAt(p.x, p.z)) + this.topOf() };
  }

  private topOf(): number {
    switch (this.kind) {
      case "balloons": return 2.2;
      case "rings": return this.ringRadius() * 0.9;
      case "bullseye": return 1.2;
      case "cart": return 4;
      case "domino": return 5;
      case "longshot": return 5;
    }
  }

  private balloonRadius(): number { return (this.kids ? 2.6 : 1.7) * this.easier; }
  private ringRadius(): number { return (this.kids ? 4.6 : 3.2) * this.easier; }
  private bullseyeRadius(): number { return (this.kids ? 7 : 5.5) * this.easier; }
  private cartRadius(): number { return (this.kids ? 3.6 : 3.2) * this.easier; }

  /**
   * A ball was played and hit nothing: everything is a little bigger the next time, and stands
   * where this player's balls go. What the ball did not reach comes nearer; the bullseye moves
   * towards the place the ball came down at, near or far.
   */
  help(): void {
    this.easier = Math.min(2.2, this.easier * (this.kids ? 1.16 : 1.08));
    if (this.kind === "bullseye") {
      const t = this.things[0];
      if (this.landed !== null) t.along += (Math.min(110, Math.max(10, this.landed)) - t.along) * (this.kids ? 0.7 : 0.5);
    } else {
      const first = Math.min(...this.things.filter((t) => !t.done).map((t) => t.along));
      if (Number.isFinite(first) && this.reached < first) {
        const nearer = Math.max(0.6, (this.reached * 0.92) / first);
        for (const t of this.things) if (!t.done) t.along = Math.max(9, t.along * nearer);
        this.railsAlong();
      }
    }
    this.layOut();
  }

  /** A ball is struck: how far it gets is measured from here. */
  begin(): void {
    this.reached = 0;
    this.landed = null;
  }

  // --- what a ball does ----------------------------------------------------------------------------

  /** The ball went from one place to another. Returns how many hits it made. */
  sweep(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): number {
    const a = this.local(from.x, from.z);
    const b = this.local(to.x, to.z);
    let hits = 0;
    this.reached = Math.max(this.reached, b.along);
    if (this.kind === "rings" || this.kind === "longshot") {
      for (const t of this.things) {
        if (t.done || a.along > t.along || b.along < t.along || b.along === a.along) continue;
        const k = (t.along - a.along) / (b.along - a.along);
        const side = a.side + (b.side - a.side) * k;
        const y = from.y + (to.y - from.y) * k;
        if (this.kind === "rings" && Math.hypot(side - t.side, y - t.y) > this.ringRadius()) continue;
        this.finish(t, this.kind === "rings" ? "ring" : "line");
        hits += 1;
      }
      return hits;
    }
    if (this.kind === "bullseye") return 0;
    const radius = this.kind === "balloons" ? this.balloonRadius() : this.kind === "cart" ? this.cartRadius() : 1.5 * this.easier;
    for (const t of this.things) {
      if (t.done) continue;
      const side = this.kind === "cart" ? this.cartSide : t.side;
      // the nearest the ball came to it, over the ground
      const vx = b.along - a.along;
      const vz = b.side - a.side;
      const len2 = vx * vx + vz * vz;
      const k = len2 > 0 ? Math.min(1, Math.max(0, ((t.along - a.along) * vx + (side - a.side) * vz) / len2)) : 0;
      if (Math.hypot(a.along + vx * k - t.along, a.side + vz * k - side) > radius) continue;
      const y = from.y + (to.y - from.y) * k;
      const top = this.kind === "balloons" ? t.y + this.balloonRadius() + (this.easier - 1) * 6 : t.y + this.topOf() * this.easier;
      if (y > top) continue;
      if (this.kind === "cart") {
        if (t.age < 1.2) continue; // one ball, one hit
        t.age = 0;
        this.cartHits += 1;
        this.cartDir *= -1;
        if (this.cartHits >= this.total) t.done = true;
        const p = this.at(t.along, side);
        this.events.push({ x: p.x, y: t.y + 2, z: p.z, kind: "cart" });
        return 1;
      }
      if (this.kind === "domino") {
        // the whole row goes, outwards from the one that was struck
        for (const o of this.things) {
          if (o.done || o.along !== t.along) continue;
          o.done = true;
          o.age = 0;
          o.wait = Math.abs(o.side - t.side) * 0.05;
        }
        return 1;
      }
      this.finish(t, "pop");
      hits += 1;
    }
    return hits;
  }

  /** The ball touched the ground, or came to rest: the bullseye counts either. */
  land(x: number, z: number): boolean {
    if (this.kind !== "bullseye") return false;
    const t = this.things[0];
    const p = this.local(x, z);
    this.landed ??= p.along;
    if (t.done || Math.hypot(p.along - t.along, p.side - t.side) > this.bullseyeRadius()) return false;
    this.finish(t, "land");
    return true;
  }

  private finish(t: Thing, kind: TargetEvent["kind"]): void {
    t.done = true;
    t.age = 0;
    const p = this.at(t.along, t.side);
    this.events.push({ x: p.x, y: t.y, z: p.z, kind });
  }

  /** What has happened since it was last asked (for sparks and sounds). */
  takeEvents(): TargetEvent[] {
    return this.events.splice(0);
  }

  // --- drawing -------------------------------------------------------------------------------------

  private mat(colour: number, glow = 0.12): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.55, emissive: colour, emissiveIntensity: glow });
    this.materials.push(m);
    return m;
  }

  private block(parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number): THREE.Mesh {
    const mesh = new THREE.Mesh(this.box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private thing(along: number, side: number): Thing {
    const t: Thing = { along, side, y: 0, done: false, group: new THREE.Group(), age: 99, wait: 0 };
    t.group.rotation.y = -this.place.yaw;
    this.things.push(t);
    this.group.add(t.group);
    return t;
  }

  private buildBalloons(count: number, d: number): void {
    const spread = this.kids ? 5.5 : 7;
    const string = this.mat(0xf4f7fb, 0);
    for (let i = 0; i < count; i++) {
      const side = (i - (count - 1) / 2) * spread;
      const t = this.thing(d + (i % 2 === 0 ? 0 : this.kids ? 5 : 9), side);
      const colour = this.mat(COLOURS[i % COLOURS.length], 0.25);
      const white = this.mat(0xffffff, 0.2);
      // a round thing out of blocks: three slabs, a glint and a knot
      const ball = new THREE.Group();
      ball.name = "ball";
      this.block(ball, colour, 0, 0, 0, 2.6, 1.7, 2.6);
      this.block(ball, colour, 0, 0, 0, 1.8, 2.7, 1.8);
      this.block(ball, white, -0.7, 0.55, 1.32, 0.5, 0.5, 0.1);
      this.block(ball, colour, 0, -1.55, 0, 0.5, 0.45, 0.5);
      t.group.add(ball);
      this.block(t.group, string, 0, -3, 0, 0.09, 1, 0.09).name = "string";
    }
  }

  private buildRings(count: number, d: number): void {
    const torus = new THREE.TorusGeometry(1, 0.085, 10, 20);
    this.geometries.push(torus);
    for (let i = 0; i < count; i++) {
      // (three of them wind a little: the straight line takes two)
      const t = this.thing(d + i * (this.kids ? 9 : 16), count > 2 ? (i % 2 === 0 ? -1 : 1) * (this.kids ? 2.6 : 1.9) : 0);
      const hoop = new THREE.Mesh(torus, this.mat(COLOURS[(i + 1) % COLOURS.length], 0.7));
      hoop.name = "hoop";
      hoop.castShadow = true;
      t.group.add(hoop);
    }
  }

  private buildBullseye(d: number): void {
    const t = this.thing(d, 0);
    const rings: [number, number][] = [[1, 0xff3b30], [0.78, 0xffffff], [0.56, 0xff3b30], [0.34, 0xffffff], [0.16, 0xffd21f]];
    rings.forEach(([r, colour], i) => {
      const disc = new THREE.CylinderGeometry(r, r, 0.12, 40);
      this.geometries.push(disc);
      const mesh = new THREE.Mesh(disc, this.mat(colour, 0.25));
      mesh.position.y = 0.06 + i * 0.07;
      mesh.name = "disc";
      mesh.receiveShadow = true;
      t.group.add(mesh);
    });
  }

  private buildCart(d: number): void {
    const t = this.thing(d, 0);
    const gold = this.mat(0xffd21f, 0.35);
    const wood = this.mat(0x9a5b2c, 0.05);
    const dark = this.mat(0x2a2c36, 0);
    this.block(t.group, wood, 0, 1.35, 0, 4.2, 1.3, 2.6);
    this.block(t.group, dark, 0, 0.75, 0, 4.6, 0.3, 2.9);
    for (const [x, y, z, s] of [[-1.2, 2.3, 0.4, 1.1], [0.1, 2.4, -0.4, 1.3], [1.3, 2.3, 0.3, 1.1], [0.2, 3.2, 0.1, 0.9]]) this.block(t.group, gold, x, y, z, s, s, s);
    for (const x of [-1.4, 1.4]) for (const z of [-1.35, 1.35]) {
      const wheel = this.block(t.group, dark, x, 0.55, z, 1.1, 1.1, 0.3);
      wheel.name = "wheel";
    }
    // the rails it runs on
    const rail = this.mat(0xb9c4d2, 0);
    const span = this.cartSpan() * 2 + 6;
    for (const z of [-1.1, 1.1]) {
      const bar = this.block(this.group, rail, 0, 0, 0, span, 0.16, 0.18);
      bar.rotation.y = -this.place.yaw;
      bar.name = "rail";
      bar.userData.off = z;
    }
    this.railsAlong();
  }

  private railsAlong(): void {
    for (const bar of this.group.children) {
      if (bar.name !== "rail") continue;
      const p = this.at(this.things[0].along - (bar.userData.off as number), 0);
      bar.position.x = p.x;
      bar.position.z = p.z;
    }
  }

  private cartSpan(): number {
    return this.kids ? 6 : 7;
  }

  private buildDominoes(rows: number, d: number): void {
    for (let r = 0; r < rows; r++) {
      const along = d + r * 9;
      for (let i = -4; i <= 4; i++) {
        const t = this.thing(along, i * 2.6);
        const white = this.mat(0xf4f7fb, 0.08);
        const pip = this.mat(COLOURS[(i + 4 + r) % COLOURS.length], 0.3);
        const slab = new THREE.Group();
        slab.name = "slab";
        this.block(slab, white, 0, 2.3, 0, 0.8, 4.6, 2.4);
        for (const y of [1.2, 2.3, 3.4]) this.block(slab, pip, 0, y, 1.22, 0.45, 0.6, 0.1);
        t.group.add(slab);
      }
    }
  }

  private buildLine(d: number): void {
    const t = this.thing(d, 0);
    const glow = this.mat(0x4ef4ff, 1);
    const post = this.mat(0xffd21f, 0.4);
    const flag = this.mat(0xff4a4a, 0.4);
    this.block(t.group, glow, 0, 0.25, 0, 30, 0.3, 0.9);
    for (const x of [-15, -7.5, 0, 7.5, 15]) {
      this.block(t.group, post, x, 2.4, 0, 0.35, 4.8, 0.35);
      this.block(t.group, flag, x + 1, 4.2, 0, 1.8, 1.1, 0.15);
    }
  }

  /** Everything on its ground, as big as it is now. */
  private layOut(): void {
    for (const t of this.things) {
      const p = this.at(t.along, t.side);
      const ground = this.groundAt(p.x, p.z);
      if (this.kind === "balloons") {
        const i = this.things.indexOf(t);
        // (never lower than the player's own feet: over a hollow a ball flew over them all)
        t.y = Math.max(ground, this.place.y) + (this.kids ? 4 : 6) + (i % 3) * (this.kids ? 0.9 : 1.8);
        const string = t.group.getObjectByName("string");
        const drop = Math.max(0.5, t.y - ground - 1.6);
        if (string) {
          string.scale.y = drop;
          string.position.y = -1.6 - drop / 2;
        }
        t.group.getObjectByName("ball")?.scale.setScalar(this.balloonRadius() / 1.7);
      } else if (this.kind === "rings") {
        // its lowest part is in the ground: a rolling ball goes through it too
        t.y = Math.max(ground, this.place.y) + this.ringRadius() * 0.72;
        t.group.getObjectByName("hoop")?.scale.setScalar(this.ringRadius());
      } else {
        t.y = ground;
      }
      if (this.kind === "bullseye") {
        t.y = this.highestUnder(t) + 0.05;
        t.group.scale.set(this.bullseyeRadius(), 1.6, this.bullseyeRadius());
      }
      if (this.kind === "cart") t.y = this.highestUnder(t) + 0.1;
      if (this.kind === "longshot") t.y = Math.max(ground, this.place.y - 1.5);
      t.group.position.set(p.x, t.y, p.z);
    }
    if (this.kind === "cart") {
      for (const rail of this.group.children) if (rail.name === "rail") rail.position.y = this.things[0].y + 0.1;
    }
  }

  /** The highest ground under a wide thing, so that it does not lie half in a hill. */
  private highestUnder(t: Thing): number {
    const wide = this.kind === "cart" ? this.cartSpan() + 2 : this.bullseyeRadius();
    const deep = this.kind === "cart" ? 2 : this.bullseyeRadius();
    let top = -Infinity;
    for (let s = -1; s <= 1; s += 0.25) {
      for (const f of [-1, -0.5, 0, 0.5, 1]) {
        if (this.kind === "bullseye" && Math.hypot(s, f) > 1.05) continue;
        const p = this.at(t.along + f * deep, t.side + s * wide);
        top = Math.max(top, this.groundAt(p.x, p.z));
      }
    }
    return top;
  }

  update(dt: number): void {
    this.clock += dt;
    for (let i = 0; i < this.things.length; i++) {
      const t = this.things[i];
      t.age += dt;
      if (this.kind === "balloons") {
        t.group.visible = !t.done;
        t.group.rotation.z = Math.sin(this.clock * 1.3 + i * 2) * 0.05;
      } else if (this.kind === "rings") {
        const hoop = t.group.getObjectByName("hoop");
        if (hoop) hoop.rotation.z = this.clock * 0.6;
        const s = t.done ? Math.max(0, 1 - t.age * 2.2) : 1;
        t.group.visible = s > 0.01;
        t.group.scale.setScalar(Math.max(0.01, s));
      } else if (this.kind === "cart") {
        if (!t.done) {
          const speed = (this.kids ? 2.4 : 3) * (1 + this.cartHits * 0.25);
          this.cartSide += this.cartDir * speed * dt;
          if (Math.abs(this.cartSide) > this.cartSpan()) this.cartDir = -Math.sign(this.cartSide);
        }
        const p = this.at(t.along, this.cartSide);
        const hop = t.age < 0.6 ? Math.sin((t.age / 0.6) * Math.PI) * 2 : 0;
        t.group.position.set(p.x, t.y + hop, p.z);
        t.group.rotation.z = t.done ? Math.min(1.5, t.age * 3) : 0;
        t.group.traverse((o) => { if (o.name === "wheel") o.rotation.z = -this.cartSide * 1.8; });
      } else if (this.kind === "domino" && t.done) {
        const before = t.age - dt - t.wait;
        const now = t.age - t.wait;
        if (now <= 0) continue;
        const slab = t.group.getObjectByName("slab");
        // over sideways, faster and faster, onto the next
        if (slab) slab.rotation.z = (t.side >= 0 ? -1 : 1) * Math.min(1.42, now * now * 9);
        if (before <= 0) {
          const p = this.at(t.along, t.side);
          this.events.push({ x: p.x, y: t.y + 1.5, z: p.z, kind: "topple" });
        }
      } else if (this.kind === "bullseye" && t.done) {
        t.group.scale.y = 1.6 + Math.max(0, 0.5 - t.age) * 6;
      }
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.group.removeFromParent();
  }
}
