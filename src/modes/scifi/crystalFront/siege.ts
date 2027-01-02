// Kristallfronten, survival: the rover stands still behind a row of bunkers and the crabs come, wave after wave.
// Nothing here can be lost. A bunker that gives way is built up again, whoever gets past them all is thrown back
// by the rover's own stardust, and a wave is over when the balls have scattered enough crabs, not before.
import * as THREE from "three";
import type { ConquestSim, EnemyUnit, FriendlyUnit, ImpactOutcome } from "./conquestSim";
import { clampToPlayableMap, getCrystalFrontMapHeight, lakeDepth, RANGE_TEE_POS } from "./mapLayout";

const TEE = RANGE_TEE_POS;
/** The bunkers stand in a bow along the edge of the mesa: how far out, and how far round from straight ahead. */
const BOW = 22.5;
export const BUNKER_ANGLES = [-0.84, -0.42, 0, 0.42, 0.84] as const;
const BUNKER_HP = 1100;
/** So long a bunker lies in ruins before it stands again. */
const REBUILD_SECONDS = 9;
/** Nobody comes nearer the rover than this. */
const NO_FURTHER = 11;
export const BOSS_EVERY = 5;

export type Reinforcement = "rangers" | "rover" | "star" | "dome";

export type SiegeNews = {
  wave?: number;
  boss?: boolean;
  gift?: Reinforcement;
  bunkerDown?: THREE.Vector3;
  bunkerUp?: THREE.Vector3;
  breach?: boolean;
};

/** How many crabs the balls have to scatter before the next wave (some ten or fifteen shots). */
export const waveSize = (wave: number): number => Math.min(190, 84 + wave * 7);
/** How many are on their feet at the same time. */
export const crowdSize = (wave: number): number => Math.min(66, 46 + wave * 2);
export const giftOf = (wave: number): Reinforcement => (["rangers", "star", "rover", "star", "dome"] as const)[(wave - 2) % 5];

export class Siege {
  wave = 1;
  scattered = 0;
  /** The big one that comes in the middle of every fifth wave. */
  boss: EnemyUnit | null = null;
  readonly bunkers: FriendlyUnit[] = [];
  private bossDue = false;
  private readonly ruins = new Map<number, number>();
  private readonly tossed = new Map<number, { t: number; x0: number; z0: number; x1: number; z1: number }>();
  private spawnIn = 0;
  private turn = 0;
  private readonly sim: ConquestSim;

  constructor(sim: ConquestSim) {
    this.sim = sim;
  }

  reset(): void {
    this.wave = 1;
    this.scattered = 0;
    this.boss = null;
    this.bossDue = false;
    this.ruins.clear();
    this.tossed.clear();
    this.bunkers.length = 0;
    this.spawnIn = 0;
    this.turn = 0;
    this.sim.resetSurvival();
    for (const a of BUNKER_ANGLES) this.bunkers.push(this.sim.placeFriendly("bunker", TEE.x + Math.sin(a) * BOW, TEE.z - Math.cos(a) * BOW, BUNKER_HP, Math.PI - a));
    for (const i of [0, 1, 2, 3]) this.guard(i);
    // the first ones are already on their way, so that the very first ball has something to hit
    for (const [d, side] of [[52, -7], [66, 9], [88, -14], [104, 6], [128, 15], [150, -8]]) this.pack("skitter", 6, TEE.x + side, TEE.z - d);
  }

  /** An explorer between two bunkers (nr 0-3), or behind them (4-7). */
  private guard(nr: number): void {
    const i = nr % 4;
    const a = (BUNKER_ANGLES[i] + BUNKER_ANGLES[i + 1]) / 2;
    const r = nr < 4 ? BOW - 0.8 : BOW - 4;
    this.sim.placeFriendly("ranger", TEE.x + Math.sin(a) * r, TEE.z - Math.cos(a) * r, 65, Math.PI - a);
  }

  /** What lands at the start of a wave. Shooting stars are for the mode to arm. */
  private reinforce(gift: Reinforcement): void {
    if (gift === "rangers") {
      const have = this.sim.aliveFriendlyCount("ranger");
      for (let i = have; i < Math.min(8, have + 2); i++) this.guard(i);
    } else if (gift === "rover") {
      const have = this.sim.aliveFriendlyCount("rover");
      if (have < 4) this.sim.placeFriendly("rover", TEE.x + (have % 2 ? 1 : -1) * (7.5 + (have >> 1) * 5.5), TEE.z + 1 + (have >> 1) * 2.5, 260, Math.PI);
    } else if (gift === "dome") {
      const have = this.sim.aliveFriendlyCount("dome");
      if (have < 2) this.sim.placeFriendly("dome", TEE.x + (have ? 1 : -1) * 14.5, TEE.z - 8, 340, Math.PI);
    }
  }

  private pack(kind: EnemyUnit["kind"], count: number, x: number, z: number): EnemyUnit[] {
    const from = this.sim.enemies.length;
    this.sim.spawnPack(kind, x, z, count, count === 1 ? 0 : 3.4 + count * 0.55);
    const band = this.sim.enemies.slice(from);
    // (they are looked at from further away than in the expedition)
    if (kind !== "queen") for (const u of band) u.mesh.scale.setScalar(kind === "skitter" ? 1.5 : 1.25);
    return band;
  }

  /** A new band sets out, from a nest if there is one standing, otherwise from over the ridge. */
  private send(): void {
    this.turn++;
    const nests = this.sim.structures.filter((s) => s.alive);
    const n = this.turn;
    let x = (((n * 37) % 71) / 71 - 0.5) * 74;
    let z = TEE.z - 165 - ((n * 13) % 30);
    if (nests.length && n % 3 !== 0) {
      const s = nests[n % nests.length];
      x = s.x + ((n * 7) % 9) - 4;
      z = s.z + 8;
    }
    if (n % 4 === 3 && this.wave > 1) this.pack("spitter", Math.min(5, 1 + (this.wave >> 1)), x, z);
    else if (n % 9 === 7 && this.wave > 2) this.pack("brute", Math.min(3, 1 + Math.floor(this.wave / 6)), x, z);
    else this.pack("skitter", 7 + (n % 3), x, z);
  }

  /** The ball has done its work: counts, and tells if the wave is over. */
  score(hits: number, news: SiegeNews): void {
    this.scattered += hits;
    if (this.boss && !this.boss.alive) this.boss = null;
    if (this.bossDue && this.scattered >= waveSize(this.wave) * 0.4) {
      this.bossDue = false;
      const [b] = this.pack("queen", 1, TEE.x + (this.wave % 2 ? 9 : -9), TEE.z - 150);
      b.hp = b.maxHp = Math.min(1100, 420 + this.wave * 24);
      this.boss = b;
      news.boss = true;
    }
    if (this.scattered < waveSize(this.wave) || this.boss || this.bossDue) return;
    this.wave++;
    this.scattered = 0;
    this.bossDue = this.wave % BOSS_EVERY === 0;
    news.wave = this.wave;
    news.gift = giftOf(this.wave);
    this.reinforce(news.gift);
    for (const b of this.bunkers) if (this.ruins.has(b.id)) this.raise(b);
    for (const b of this.bunkers) this.sim.heal(b);
  }

  private raise(b: FriendlyUnit): void {
    this.ruins.delete(b.id);
    b.alive = true;
    this.sim.heal(b);
  }

  /** The nearest crabs to a spot, one from each band: where the sparks of a ball jump to. */
  sparksFrom(x: number, z: number, reach: number, count: number): EnemyUnit[] {
    const out: EnemyUnit[] = [];
    const near = this.sim.enemies.filter((u) => u.alive && Math.hypot(u.x - x, u.z - z) < reach).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    for (const u of near) {
      if (out.length >= count) break;
      if (out.every((o) => Math.hypot(o.x - u.x, o.z - u.z) > 9)) out.push(u);
    }
    return out;
  }

  /** The thickest band ahead: what is worth a ball, and how far it is. */
  best(): { x: number; z: number } | null {
    let best: { x: number; z: number; score: number } | null = null;
    for (const u of this.sim.enemies) {
      if (!u.alive || this.tossed.has(u.id)) continue;
      const d = Math.hypot(u.x - TEE.x, u.z - TEE.z);
      const off = Math.abs(Math.atan2(u.x - TEE.x, TEE.z - u.z));
      if (d < 24 || off > 0.5) continue;
      let n = 0;
      for (const o of this.sim.enemies) if (o.alive && Math.hypot(o.x - u.x, o.z - u.z) < 8) n++;
      const score = Math.min(n, 9) * 3 + (u.kind === "queen" ? 40 : 0) - d * 0.12 - off * 30;
      if (!best || score > best.score) best = { x: u.x, z: u.z, score };
    }
    return best;
  }

  private hurt(b: FriendlyUnit, much: number, news: SiegeNews): void {
    if (!b.alive) return;
    this.sim.damageFriendly(b, much);
    if (b.alive) return;
    b.mesh.visible = true; // (it stays, as a heap)
    this.ruins.set(b.id, REBUILD_SECONDS);
    news.bunkerDown = b.mesh.position.clone();
  }

  /** Throws a crab in a high curve back where it came from. */
  private toss(u: EnemyUnit): void {
    const back = 46 + (u.id % 5) * 7;
    const to = clampToPlayableMap(u.x + ((u.id % 7) - 3) * 4, u.z - back);
    this.tossed.set(u.id, { t: 0, x0: u.x, z0: u.z, x1: to.x, z1: to.z });
  }

  update(dt: number, elapsed: number): SiegeNews {
    const news: SiegeNews = {};
    this.sim.sweep();

    // enough of them on their feet
    this.spawnIn -= dt;
    if (this.spawnIn <= 0 && this.sim.aliveEnemyCount() < crowdSize(this.wave)) {
      this.spawnIn = Math.max(0.8, 1.7 - this.wave * 0.06);
      this.send();
    }

    // ruins and new walls
    for (const b of this.bunkers) {
      const left = this.ruins.get(b.id);
      if (left !== undefined) {
        if (left - dt > 0) this.ruins.set(b.id, left - dt);
        else {
          this.raise(b);
          news.bunkerUp = b.mesh.position.clone();
        }
      }
      const s = b.mesh.scale.y;
      b.mesh.scale.y = s + ((b.alive ? 1 : 0.26) - s) * Math.min(1, dt * (b.alive ? 3 : 7));
    }

    const pace = 1 + Math.min(0.5, this.wave * 0.025);
    let breach = false;
    for (const u of this.sim.enemies) {
      if (!u.alive) continue;
      const air = this.tossed.get(u.id);
      if (air) {
        air.t += dt / 1.5;
        const p = Math.min(1, air.t);
        u.x = air.x0 + (air.x1 - air.x0) * p;
        u.z = air.z0 + (air.z1 - air.z0) * p;
        u.mesh.position.set(u.x, getCrystalFrontMapHeight(u.x, u.z) + Math.sin(p * Math.PI) * 14 + (1 - p) * 0.5, u.z);
        u.mesh.rotation.set(p * Math.PI * 4, u.mesh.rotation.y, 0);
        if (p >= 1) {
          u.mesh.rotation.x = 0;
          this.tossed.delete(u.id);
        }
        continue;
      }
      u.fireCooldown = Math.max(0, u.fireCooldown - dt);

      // to the bunker straight ahead of it; if that one is down, on towards the rover
      let mark = this.bunkers[0];
      for (const b of this.bunkers) if (Math.abs(b.x - u.x) + Math.abs(b.z - u.z) * 0.25 < Math.abs(mark.x - u.x) + Math.abs(mark.z - u.z) * 0.25) mark = b;
      const open = !mark.alive && u.kind !== "queen" && u.kind !== "spitter";
      const stop = u.kind === "queen" ? 25 : u.kind === "spitter" ? 17 + (u.id % 4) * 1.5 : u.kind === "brute" ? 6.2 : 4.3 + (u.id % 3) * 0.7;
      const gx = open ? TEE.x + ((u.id % 9) - 4) * 1.7 : mark.x + ((u.id % 7) - 3) * (u.kind === "queen" ? 0 : 0.95);
      const gz = open ? TEE.z : mark.z;
      const dx = gx - u.x;
      const dz = gz - u.z;
      const dist = Math.hypot(dx, dz) || 1;
      const goal = open ? NO_FURTHER : stop;
      const speed = (u.kind === "skitter" ? 4.1 + (u.id % 4) * 0.35 : u.kind === "spitter" ? 3.1 : u.kind === "brute" ? 2.5 : 3.4) * pace;
      let going = 0;
      if (dist > goal) {
        going = 1;
        // (scuttling a little from side to side, and round the lakes)
        const sway = Math.sin(elapsed * 1.1 + u.phase) * 0.45 * Math.min(1, (dist - goal) / 12);
        let vx = dx / dist + sway * (-dz / dist);
        let vz = dz / dist + sway * (dx / dist);
        if (lakeDepth(u.x + vx * 4, u.z + vz * 4) > 0.15) [vx, vz] = [u.x > 0 ? -0.95 : 0.95, 0.3];
        u.x += vx * speed * dt;
        u.z += vz * speed * dt;
        u.mesh.rotation.y = Math.atan2(vx, vz);
      } else if (open) breach = true;
      else {
        u.mesh.rotation.y = Math.atan2(dx, dz);
        if (u.fireCooldown <= 0) {
          u.fireCooldown = u.kind === "queen" ? 2.6 : u.kind === "spitter" ? 1.9 : 1.1;
          if (u.kind === "spitter" || u.kind === "queen") this.sim.spit(u, mark, u.kind === "queen" ? 5.5 : 1.8);
          this.hurt(mark, u.kind === "queen" ? 26 : u.kind === "brute" ? 13 : u.kind === "spitter" ? 6 : 3.2, news);
        }
      }
      const beat = u.kind === "skitter" ? 10.5 : u.kind === "brute" ? 4.5 : u.kind === "queen" ? 3.2 : 0;
      const high = u.kind === "skitter" ? 0.16 : u.kind === "queen" ? 0.4 : 0.12;
      const hop = going ? Math.abs(Math.sin(elapsed * beat + u.phase)) * high : u.kind === "spitter" ? 0 : Math.max(0, Math.sin(elapsed * 6 + u.phase)) * high * 1.8;
      u.mesh.position.set(u.x, getCrystalFrontMapHeight(u.x, u.z) + hop, u.z);
      if (u.kind === "queen") u.mesh.rotation.z = Math.sin(elapsed * 1.6) * 0.06 * (going ? 1 : 0.4);
    }

    if (breach) {
      news.breach = true;
      for (const u of this.sim.enemies) if (u.alive && u.kind !== "queen" && !this.tossed.has(u.id) && Math.hypot(u.x - TEE.x, u.z - TEE.z) < 34) this.toss(u);
      for (const b of this.bunkers) if (!b.alive) this.raise(b);
    }
    return news;
  }
}

/** Two blasts as one. */
export function addOutcome(to: ImpactOutcome, from: ImpactOutcome): void {
  to.damaged ||= from.damaged;
  to.kills += from.kills;
  to.structuresDestroyed += from.structuresDestroyed;
  to.killedPositions.push(...from.killedPositions);
  to.destroyedStructurePositions.push(...from.destroyedStructurePositions);
}
