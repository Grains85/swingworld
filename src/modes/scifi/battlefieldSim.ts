import * as THREE from "three";
import { getLostTempleHeight } from "./lostTempleTerrain";

export type Faction = "terran" | "protoss" | "zerg";

type SimUnit = {
  faction: Faction;
  role: "infantry" | "heavy";
  mesh: THREE.Group;
  x: number;
  z: number;
  vx: number;
  vz: number;
  waypointX: number;
  waypointZ: number;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  alive: boolean;
  phase: number;
};

type TracerBolt = {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  t: number;
  duration: number;
};

export type RangeStrikeResult = {
  kills: number;
  byFaction: Record<Faction, number>;
  directHit: boolean;
  killedPositions: THREE.Vector3[];
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Live AI-vs-AI Brood War skirmish simulator for "Slagfälts-Range" mode:
 * Terran (left base), Protoss (right Nexus), and Zerg (far Hatchery) continuously spawn,
 * march into the Lost Temple ruins & expansions, fire glowing projectiles at each other,
 * explode, and reinforce — turning the entire map below the cliff into a living battle!
 */
export class BattlefieldSim {
  readonly group = new THREE.Group();
  private readonly units: SimUnit[] = [];
  private readonly tracers: TracerBolt[] = [];
  private spawnTimer = 0;

  private readonly terranArmorMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.6, roughness: 0.35 });
  private readonly terranSteelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 });
  private readonly protossGoldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.75, roughness: 0.25 });
  private readonly protossPsiMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  private readonly zergCarapaceMat = new THREE.MeshStandardMaterial({ color: 0x7e22ce, roughness: 0.5, metalness: 0.2 });
  private readonly zergBodyMat = new THREE.MeshStandardMaterial({ color: 0x7c3f2c, roughness: 0.6 });
  private readonly lingBodyGeo = new THREE.SphereGeometry(0.28, 6, 5);
  private readonly lingCrestGeo = new THREE.ConeGeometry(0.2, 0.46, 4);

  private readonly tracerGeo = new THREE.BoxGeometry(0.18, 0.18, 2.2);
  private readonly terranBoltMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  private readonly protossBoltMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  private readonly zergBoltMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.group.visible = false;
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
    if (visible && this.units.length === 0) {
      this.seedInitialBattle();
    }
  }

  aliveCount(): number {
    let n = 0;
    for (const u of this.units) if (u.alive) n++;
    return n;
  }

  clear(): void {
    for (const u of this.units) this.group.remove(u.mesh);
    this.units.length = 0;
    for (const tr of this.tracers) this.group.remove(tr.mesh);
    this.tracers.length = 0;
  }

  seedInitialBattle(): void {
    this.clear();
    // Terran squad marching from left outpost (-28, -92) & staging
    for (let i = 0; i < 11; i++) {
      this.spawnUnit("terran", i < 2 ? "heavy" : "infantry", -24 + Math.random() * 16, -66 - Math.random() * 38);
    }
    // Protoss squad advancing from right Nexus (+29, -98)
    for (let i = 0; i < 11; i++) {
      this.spawnUnit("protoss", i < 3 ? "heavy" : "infantry", 8 + Math.random() * 18, -68 - Math.random() * 42);
    }
    // Massive swarm of tiny Zerglings + Hydralisks pouring down from north Hatchery (0, -162)
    for (let i = 0; i < 4; i++) {
      this.spawnUnit("zerg", "heavy", -16 + Math.random() * 32, -118 - Math.random() * 30);
    }
    const lingClusters: [number, number][] = [
      [-10, -76],
      [8, -88],
      [-4, -108],
      [12, -124],
      [-12, -138],
    ];
    for (const [cx, cz] of lingClusters) {
      for (let i = 0; i < 9; i++) {
        this.spawnUnit(
          "zerg",
          "infantry",
          clamp(cx + (Math.random() - 0.5) * 9, -28, 28),
          clamp(cz + (Math.random() - 0.5) * 9, -158, -50),
        );
      }
    }
  }

  private buildUnitMesh(faction: Faction, role: "infantry" | "heavy"): THREE.Group {
    const g = new THREE.Group();
    if (faction === "terran") {
      if (role === "heavy") {
        // Mini Siege Tank
        const hull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 2.7), this.terranArmorMat);
        hull.position.y = 0.55;
        g.add(hull);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.4, 8), this.terranSteelMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, 1.05, 1.5);
        g.add(barrel);
      } else {
        // Terran Marine
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 1.45, 7), this.terranArmorMat);
        torso.position.y = 0.85;
        g.add(torso);
        const visor = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), this.terranSteelMat);
        visor.position.y = 1.65;
        g.add(visor);
      }
    } else if (faction === "protoss") {
      if (role === "heavy") {
        // Protoss Dragoon tripod
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), this.protossPsiMat);
        core.position.y = 1.35;
        g.add(core);
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.9, 0.65, 6), this.protossGoldMat);
        shell.position.y = 1.1;
        g.add(shell);
      } else {
        // Protoss Zealot with twin glowing psi blades
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 1.6, 6), this.protossGoldMat);
        body.position.y = 0.9;
        g.add(body);
        for (const sx of [-0.62, 0.62]) {
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 1.15), this.protossPsiMat);
          blade.position.set(sx, 1.15, 0.55);
          g.add(blade);
        }
      }
    } else if (role === "heavy") {
      // Hydralisk
      const scale = 1.38;
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.62 * scale, 8, 6), this.zergBodyMat);
      body.scale.set(0.9, 0.8, 1.45);
      body.position.y = 0.65 * scale;
      g.add(body);
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.45 * scale, 1.1 * scale, 5), this.zergCarapaceMat);
      crest.position.set(0, 1.15 * scale, 0.1);
      g.add(crest);
    } else {
      // Tiny fast-scurrying Zergling (shared geometry for huge 45+ swarms at 60fps!)
      const body = new THREE.Mesh(this.lingBodyGeo, this.zergBodyMat);
      body.scale.set(0.92, 0.72, 1.5);
      body.position.y = 0.28;
      g.add(body);
      const crest = new THREE.Mesh(this.lingCrestGeo, this.zergCarapaceMat);
      crest.rotation.x = Math.PI * 0.44;
      crest.position.set(0, 0.44, -0.05);
      g.add(crest);
    }
    return g;
  }

  private pickContestedWaypoint(): [number, number] {
    const spots: [number, number][] = [
      [0, -86],
      [-10, -72],
      [10, -76],
      [0, -108],
      [-12, -118],
      [12, -118],
      [0, -56],
    ];
    const s = spots[Math.floor(Math.random() * spots.length)];
    return [s[0] + (Math.random() - 0.5) * 14, s[1] + (Math.random() - 0.5) * 14];
  }

  private spawnUnit(faction: Faction, role: "infantry" | "heavy", x: number, z: number): void {
    const mesh = this.buildUnitMesh(faction, role);
    const y = getLostTempleHeight(x, z);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    const [wx, wz] = this.pickContestedWaypoint();
    const maxHp = role === "heavy" ? 4.0 : 2.0;
    this.units.push({
      faction,
      role,
      mesh,
      x,
      z,
      vx: 0,
      vz: 0,
      waypointX: wx,
      waypointZ: wz,
      hp: maxHp,
      maxHp,
      fireCooldown: 0.4 + Math.random() * 1.4,
      alive: true,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private spawnTracer(faction: Faction, from: THREE.Vector3, to: THREE.Vector3): void {
    if (this.tracers.length > 42) return;
    const mat =
      faction === "terran"
        ? this.terranBoltMat
        : faction === "protoss"
          ? this.protossBoltMat
          : this.zergBoltMat;
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.position.copy(from);
    mesh.lookAt(to);
    this.group.add(mesh);
    this.tracers.push({
      mesh,
      start: from.clone(),
      end: to.clone(),
      t: 0,
      duration: 0.22 + Math.random() * 0.12,
    });
  }

  applyArtilleryStrike(impactX: number, impactZ: number, blastRadius: number): RangeStrikeResult {
    const byFaction: Record<Faction, number> = { terran: 0, protoss: 0, zerg: 0 };
    let kills = 0;
    let closest = Infinity;
    const killedPositions: THREE.Vector3[] = [];

    for (const u of this.units) {
      if (!u.alive) continue;
      const d = Math.hypot(u.x - impactX, u.z - impactZ);
      if (d < closest) closest = d;
      if (d <= blastRadius) {
        u.alive = false;
        u.mesh.visible = false;
        kills++;
        byFaction[u.faction]++;
        killedPositions.push(new THREE.Vector3(u.x, getLostTempleHeight(u.x, u.z) + 0.9, u.z));
      }
    }

    return {
      kills,
      byFaction,
      directHit: kills > 0 && closest <= blastRadius * 0.65,
      killedPositions,
    };
  }

  update(dt: number, elapsed: number): void {
    if (!this.group.visible) return;

    // Periodic reinforcement waves from all 3 faction bases so the match stays lively!
    this.spawnTimer += dt;
    if (this.spawnTimer >= 1.6) {
      this.spawnTimer = 0;
      const counts: Record<Faction, number> = { terran: 0, protoss: 0, zerg: 0 };
      for (const u of this.units) if (u.alive) counts[u.faction]++;

      if (counts.terran < 12) {
        this.spawnUnit("terran", Math.random() < 0.22 ? "heavy" : "infantry", -26 + (Math.random() - 0.5) * 6, -90 + (Math.random() - 0.5) * 10);
      }
      if (counts.protoss < 12) {
        this.spawnUnit("protoss", Math.random() < 0.28 ? "heavy" : "infantry", 26 + (Math.random() - 0.5) * 6, -96 + (Math.random() - 0.5) * 10);
      }
      if (counts.zerg < 46) {
        // Spawn a tight brood of tiny Zerglings (plus occasional Hydralisk) from the Hatchery
        const broodX = (Math.random() - 0.5) * 18;
        const broodZ = -148 + (Math.random() - 0.5) * 12;
        const burst = Math.min(5, 46 - counts.zerg);
        for (let b = 0; b < burst; b++) {
          const role = b === 0 && Math.random() < 0.14 ? "heavy" : "infantry";
          this.spawnUnit("zerg", role, broodX + (Math.random() - 0.5) * 5, broodZ + (Math.random() - 0.5) * 5);
        }
      }

      // Prune dead units cleanly
      if (this.units.length > 110) {
        for (let i = this.units.length - 1; i >= 0; i--) {
          if (!this.units[i].alive) {
            this.group.remove(this.units[i].mesh);
            this.units.splice(i, 1);
          }
        }
      }
    }

    // Autonomous AI movement & rival-faction combat
    for (const u of this.units) {
      if (!u.alive) continue;

      // Find nearest enemy of a rival faction
      let enemy: SimUnit | null = null;
      let enemyDist = Infinity;
      for (const other of this.units) {
        if (!other.alive || other.faction === u.faction) continue;
        const d = Math.hypot(other.x - u.x, other.z - u.z);
        if (d < enemyDist) {
          enemyDist = d;
          enemy = other;
        }
      }

      const engageRange = u.faction === "zerg" && u.role === "infantry" ? 4.5 : 19.0;
      let tx = u.waypointX;
      let tz = u.waypointZ;
      let moving = true;

      if (enemy && enemyDist < 34) {
        tx = enemy.x;
        tz = enemy.z;
        if (enemyDist <= engageRange) {
          moving = false;
        }
      } else if (Math.hypot(tx - u.x, tz - u.z) < 5) {
        const [nx, nz] = this.pickContestedWaypoint();
        u.waypointX = nx;
        u.waypointZ = nz;
      }

      const dx = tx - u.x;
      const dz = tz - u.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (moving) {
        const speed = u.faction === "zerg" ? (u.role === "infantry" ? 8.8 : 5.4) : u.role === "heavy" ? 3.4 : 4.5;
        u.x = clamp(u.x + (dx / dist) * speed * dt, -36, 36);
        u.z = clamp(u.z + (dz / dist) * speed * dt, -162, -38);
      }

      const y = getLostTempleHeight(u.x, u.z);
      const bob = moving ? Math.abs(Math.sin(elapsed * 8 + u.phase)) * 0.18 : 0;
      u.mesh.position.set(u.x, y + bob, u.z);
      u.mesh.rotation.y = Math.atan2(dx, dz);

      // Fire at engaged rival
      u.fireCooldown -= dt;
      if (enemy && enemyDist <= engageRange + 2.5 && u.fireCooldown <= 0) {
        u.fireCooldown = 0.85 + Math.random() * 0.9;
        const from = new THREE.Vector3(u.x, y + 1.2, u.z);
        const to = new THREE.Vector3(enemy.x, getLostTempleHeight(enemy.x, enemy.z) + 1.0, enemy.z);
        this.spawnTracer(u.faction, from, to);
        enemy.hp -= u.role === "heavy" ? 0.65 : 0.35;
        if (enemy.hp <= 0) {
          enemy.alive = false;
          enemy.mesh.visible = false;
        }
      }
    }

    // Update glowing combat tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.t += dt / tr.duration;
      if (tr.t >= 1) {
        this.group.remove(tr.mesh);
        this.tracers.splice(i, 1);
      } else {
        tr.mesh.position.lerpVectors(tr.start, tr.end, tr.t);
      }
    }
  }

  dispose(): void {
    this.clear();
    this.group.parent?.remove(this.group);
    this.tracerGeo.dispose();
    this.terranArmorMat.dispose();
    this.terranSteelMat.dispose();
    this.protossGoldMat.dispose();
    this.protossPsiMat.dispose();
    this.zergCarapaceMat.dispose();
    this.zergBodyMat.dispose();
    this.lingBodyGeo.dispose();
    this.lingCrestGeo.dispose();
    this.terranBoltMat.dispose();
    this.protossBoltMat.dispose();
    this.zergBoltMat.dispose();
  }
}

