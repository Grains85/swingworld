// Trädgårdsäventyret: the one who travels. A gardener's child in dungarees and red boots with a golf club, the
// hedgehog looking out of the rucksack; and the things one rides on between the stops.
import * as THREE from "three";
import { castShadows, Kit, weld } from "../../shared/figureKit";
import { buildFriend } from "../garden/cast";
import type { RideKind } from "./story";

const ease = (t: number): number => t * t * (3 - 2 * t);

export class Hero {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly arms: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];
  private readonly club = new THREE.Group();
  private readonly rides: Partial<Record<RideKind, THREE.Group>> = {};
  private ride: RideKind | null = null;
  private clock = 0;
  private swinging = 9;
  private cheering = 0;

  constructor() {
    const k = new Kit();
    const skin = k.mat(0xf0b98c, 0.7);
    const denim = k.mat(0x3a6fc4, 0.85);
    const shirt = k.mat(0xffd23f, 0.85);
    const boot = k.mat(0xe0433a, 0.35);
    const b = this.body;
    k.ball(b, 0.3, denim, [0, 0.86, 0], [1, 1.1, 0.82]);
    k.ball(b, 0.285, shirt, [0, 1.06, 0], [1.02, 0.95, 0.84]);
    k.box(b, 0.32, 0.3, 0.06, denim, [0, 1.03, 0.24], [-0.12, 0, 0]);
    for (const s of [-1, 1]) {
      k.box(b, 0.07, 0.42, 0.05, denim, [s * 0.15, 1.19, 0.17], [-0.5, 0, 0]);
      k.ball(b, 0.035, k.mat(0xffe08a, 0.3, 0.6), [s * 0.13, 1.15, 0.29]);
    }
    // the rucksack
    k.ball(b, 0.27, k.mat(0x3f9a5a, 0.85), [0, 1.05, -0.32], [0.95, 1.1, 0.72]);
    k.box(b, 0.3, 0.1, 0.12, k.mat(0x8a5a34, 0.8), [0, 0.96, -0.5]);
    weld(b);
    const igge = buildFriend("hedgehog");
    igge.head.scale.setScalar(0.42);
    igge.head.position.set(0, 1.42, -0.36);
    igge.head.rotation.y = Math.PI * 0.12;
    b.add(igge.head);

    const h = this.head;
    h.position.y = 1.38;
    k.ball(h, 0.3, skin, [0, 0.2, 0], [1.02, 1, 0.98]);
    k.ball(h, 0.315, k.mat(0x8a4a22, 0.95), [0, 0.27, -0.045], [1.02, 0.95, 0.98]);
    k.ball(h, 0.29, skin, [0, 0.18, 0.055], [0.98, 0.94, 0.92]);
    for (const s of [-1, 1]) {
      k.ball(h, 0.042, k.mat(0x2a1a20, 0.2), [s * 0.11, 0.21, 0.315]);
      k.ball(h, 0.05, k.mat(0xff9a8a, 0.8), [s * 0.18, 0.12, 0.27], [1, 0.7, 0.4]);
      k.ball(h, 0.075, skin, [s * 0.305, 0.18, 0]);
      k.ball(h, 0.13, k.mat(0x8a4a22, 0.95), [s * 0.31, 0.02, -0.12], [0.85, 1.5, 0.85]);
      k.ball(h, 0.06, boot, [s * 0.3, 0.16, -0.12]);
    }
    k.ball(h, 0.035, skin, [0, 0.15, 0.345]);
    k.add(h, new THREE.TorusGeometry(0.07, 0.015, 6, 14, Math.PI), k.mat(0x9a3a3a, 0.7), [0, 0.1, 0.32], 1, [0, 0, Math.PI]);
    // a straw hat with a leaf in it
    k.tube(h, 0.52, 0.52, 0.035, k.mat(0xf0cc72, 0.95), [0, 0.42, 0], [-0.08, 0, 0], 26);
    k.add(h, new THREE.SphereGeometry(0.29, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(0xf0cc72, 0.95), [0, 0.42, 0], [1, 0.9, 1], [-0.08, 0, 0]);
    k.tube(h, 0.298, 0.302, 0.07, boot, [0, 0.46, 0], [-0.08, 0, 0], 24);
    k.ball(h, 0.12, k.mat(0x5fc04a, 0.7), [0.27, 0.58, 0.02], [0.35, 1.2, 0.7], [0, 0, -0.5]);
    weld(h);

    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(s * 0.3, 1.2, 0);
      k.ball(arm, 0.105, shirt, [0, 0, 0]);
      k.tube(arm, 0.075, 0.065, 0.3, skin, [0, -0.2, 0], [0, 0, 0], 12);
      k.ball(arm, 0.085, k.mat(0xffffff, 0.7), [0, -0.38, 0]);
      weld(arm);
      this.arms.push(arm);
      const leg = new THREE.Group();
      leg.position.set(s * 0.14, 0.66, 0);
      k.tube(leg, 0.115, 0.105, 0.36, denim, [0, -0.18, 0], [0, 0, 0], 12);
      k.tube(leg, 0.12, 0.12, 0.2, boot, [0, -0.44, 0], [0, 0, 0], 14);
      k.ball(leg, 0.13, boot, [0, -0.57, 0.06], [0.92, 0.66, 1.45]);
      weld(leg);
      this.legs.push(leg);
    }
    const c = this.club;
    k.tube(c, 0.02, 0.014, 0.95, k.mat(0xdfe6ec, 0.25, 0.8), [0, -0.5, 0], [0, 0, 0], 8);
    k.tube(c, 0.03, 0.026, 0.24, k.mat(0x222a33, 0.8), [0, -0.05, 0], [0, 0, 0], 8);
    k.ball(c, 0.09, boot, [0, -0.98, 0.05], [0.8, 0.7, 1.35]);
    weld(c);
    c.position.y = -0.36;
    this.arms[1].add(c);
    this.body.add(h, ...this.arms, ...this.legs);
    castShadows(this.body);
    this.group.add(this.body);
    this.buildRides(k);
    this.group.scale.setScalar(1.12);
  }

  private buildRides(k: Kit): void {
    const wood = k.mat(0xc08448, 0.75);
    const red = k.mat(0xe0433a, 0.4);
    const sled = new THREE.Group();
    for (const s of [-1, 1]) {
      k.tube(sled, 0.045, 0.045, 1.9, red, [s * 0.38, 0.07, 0.05], [Math.PI / 2, 0, 0], 8);
      k.add(sled, new THREE.TorusGeometry(0.3, 0.045, 8, 14, Math.PI * 0.6), red, [s * 0.38, 0.37, 1.0], 1, [0, -Math.PI / 2, 0]);
      for (const z of [-0.6, 0.5]) k.box(sled, 0.06, 0.25, 0.06, red, [s * 0.38, 0.2, z]);
    }
    for (let i = 0; i < 4; i++) k.box(sled, 0.2, 0.05, 1.8, wood, [-0.33 + i * 0.22, 0.34, 0]);
    this.rides.sled = sled;
    const cart = new THREE.Group();
    k.box(cart, 1.5, 0.12, 1.9, k.mat(0x7a5236, 0.85), [0, 0.42, 0]);
    for (const s of [-1, 1]) {
      k.box(cart, 0.1, 0.8, 1.9, wood, [s * 0.78, 0.8, 0], [0, 0, -s * 0.12]);
      k.box(cart, 1.6, 0.8, 0.1, wood, [0, 0.8, s * 0.95], [s * 0.12, 0, 0]);
      for (const z of [-0.6, 0.6]) k.tube(cart, 0.27, 0.27, 0.12, k.mat(0x4a5462, 0.35, 0.7), [s * 0.75, 0.3, z], [0, 0, Math.PI / 2], 18);
    }
    k.ball(cart, 0.17, k.mat(0xffe08a, 0.3, 0, 1.4), [0, 1.0, 1.1]);
    this.rides.cart = cart;
    const balloon = new THREE.Group();
    k.tube(balloon, 0.72, 0.6, 0.72, k.mat(0xb8803f, 0.95), [0, 0.38, 0], [0, 0, 0], 14);
    k.add(balloon, new THREE.TorusGeometry(0.73, 0.07, 8, 20), wood, [0, 0.74, 0], 1, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 4; i++) k.tube(balloon, 0.018, 0.018, 2.5, wood, [Math.cos(i * 1.571 + 0.785) * 0.85, 1.95, Math.sin(i * 1.571 + 0.785) * 0.85], [Math.sin(i * 1.571 + 0.785) * 0.13, 0, -Math.cos(i * 1.571 + 0.785) * 0.13], 5);
    for (let i = 0; i < 10; i++) k.add(balloon, new THREE.SphereGeometry(2.4, 6, 18, (i * Math.PI) / 5, Math.PI / 5), k.mat([0xff5a5a, 0xffffff, 0xffc83a, 0x2fa8c8][i % 4], 0.6), [0, 5.0, 0], [1, 1.12, 1]);
    k.tube(balloon, 0.62, 0.42, 0.5, red, [0, 2.75, 0], [0, 0, 0], 16);
    this.rides.balloon = balloon;
    for (const r of Object.values(this.rides)) {
      weld(r);
      castShadows(r);
      r.visible = false;
      this.group.add(r);
    }
  }

  mount(ride: RideKind | null): void {
    this.ride = ride;
    for (const [name, r] of Object.entries(this.rides)) r.visible = name === ride;
  }

  /** How high over the road one is, `k` of the way (0..1) to the next stop. */
  lift(k: number): number {
    if (this.ride === "hop") return Math.abs(Math.sin(k * Math.PI * 2)) * 3.4;
    if (this.ride === "balloon") return Math.sin(k * Math.PI) * 5.5;
    if (this.ride === "sled") return Math.max(0, Math.sin(k * Math.PI * 3)) * 0.8 * (k > 0.3 && k < 0.7 ? 1 : 0);
    return 0;
  }

  swing(): void {
    this.swinging = 0;
  }

  cheer(seconds = 1.2): void {
    this.cheering = Math.max(this.cheering, seconds);
  }

  /** Standing at the ball (side on, as golfers do) or on the way (`pace` 0..1). */
  update(dt: number, pace: number): void {
    this.clock += dt;
    this.swinging += dt;
    this.cheering = Math.max(0, this.cheering - dt);
    const [left, right] = this.arms;
    const t = this.clock;
    const b = this.body;
    const sits = this.ride === "sled" || this.ride === "cart";
    b.position.set(0, 0, 0);
    b.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.club.rotation.set(0, 0, 0);
    if (pace > 0.02 || this.ride === "balloon") {
      const free = this.ride === null || this.ride === "run" || this.ride === "hop";
      const step = t * 13;
      const leg = free ? Math.sin(step) * (this.ride === "hop" ? 0.35 : 1.05) * pace : 0;
      this.legs[0].rotation.x = leg;
      this.legs[1].rotation.x = -leg;
      if (sits) for (const l of this.legs) l.rotation.x = -1.35;
      left.rotation.set(free ? -leg * 0.9 : -1.2, 0, free ? -0.15 : -0.3);
      right.rotation.set(free ? leg * 0.9 : this.ride === "balloon" ? -2.6 : -1.1, 0, free ? 0.15 : 0.25);
      this.club.rotation.x = -1.5;
      b.position.y = free ? Math.abs(Math.sin(step)) * 0.1 * pace : this.ride === "balloon" ? 0.1 : sits ? (this.ride === "sled" ? -0.24 : -0.12) : 0;
      b.rotation.x = free ? 0.2 * pace : 0;
      b.rotation.z = Math.sin(t * 5) * (sits ? 0.06 : 0.02);
      return;
    }
    for (const l of this.legs) l.rotation.set(0, 0, 0);
    this.legs[0].rotation.z = -0.13;
    this.legs[1].rotation.z = 0.13;
    if (this.cheering > 0 && this.swinging > 0.75) {
      b.position.y = Math.abs(Math.sin(t * 9)) * 0.38;
      left.rotation.set(0, 0, -2.7 - Math.sin(t * 14) * 0.25);
      right.rotation.set(0, 0, 2.7 + Math.sin(t * 14) * 0.25);
      return;
    }
    // the swing: up over the shoulder and through (the figure faces the ball, the target is to its left)
    const s = this.swinging;
    const wind = s < 0.12 ? -1.1 * ease(s / 0.12) : s < 0.26 ? -1.1 + 3.4 * ease((s - 0.12) / 0.14) : s < 0.8 ? 2.3 : 2.3 * Math.max(0, 1 - (s - 0.8) * 3);
    b.rotation.y = wind * 0.42;
    b.rotation.x = 0.16;
    const reach = -0.75;
    left.rotation.set(reach, 0, 0.42 + wind);
    right.rotation.set(reach, 0, -0.42 + wind);
    this.club.rotation.set(-0.3, 0, wind * 0.35 + 0.2);
    this.head.rotation.set(0.12, s < 0.35 ? -wind * 0.3 : 0.9 * Math.max(0, 1 - Math.max(0, s - 1.4)) + Math.sin(t * 0.9) * 0.06, 0);
    b.position.y = Math.sin(t * 2.2) * 0.012;
  }
}
