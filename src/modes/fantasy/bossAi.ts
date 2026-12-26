import type { BossId } from "./BossBattleMode";

export type BossAiState =
  | "intro"
  | "prowl"
  | "telegraph"
  | "attack"
  | "recover"
  | "stagger"
  | "phaseTransition"
  | "defeat";

export type BossAttackKind =
  | "lunge"
  | "sweep"
  | "ranged"
  | "sonic"
  | "beam"
  | "barrage"
  | "breath";

export type BossAttackDef = {
  id: string;
  kind: BossAttackKind;
  minPhase: 1 | 2 | 3;
  nameSv: string;
  nameEn: string;
  telegraphSv: string;
  telegraphEn: string;
  impactSv: string;
  impactEn: string;
  lungeZ: number;
  jumpY: number;
  attackDuration: number;
  impactAtFrac: number;
  projectileCount: number;
  projectileColor: number;
  beamColor?: number;
};

export type BossPose = {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  leftArmZ: number;
  rightArmZ: number;
  leftArmX: number;
  rightArmX: number;
  wingSweepY: number;
  headYaw: number;
  headPitch: number;
  jawOpen: number;
  corePulseScale: number;
  emissiveBoost: number;
  flailSwing: number;
  clapperSwing: number;
  tentacleBoost: number;
  hullRoll: number;
  hullPitch: number;
};

export type BossAiSnapshot = {
  state: BossAiState;
  stateTime: number;
  stateDuration: number;
  currentAttack: BossAttackDef | null;
  attackImpactFired: boolean;
  introSlamFired: boolean;
  shieldActive: boolean;
  shieldTimer: number;
  patrolX: number;
  patrolTargetX: number;
  attackIndex: number;
};

const BOSS_ATTACKS: Record<BossId, BossAttackDef[]> = {
  "bell-titan": [
    {
      id: "cathedral-lunge",
      kind: "lunge",
      minPhase: 1,
      nameSv: "Katedralsutfall",
      nameEn: "Cathedral Charge",
      telegraphSv: "⚡ LADDAR UTFALL — SLÅ FÖR KONTRING!",
      telegraphEn: "⚡ CHARGING LUNGE — HIT TO COUNTER!",
      impactSv: "💥 KLOCK-TITANEN SLAMMAR MARKEN!",
      impactEn: "💥 BELL-TITAN SLAMS THE COURTYARD!",
      lungeZ: 28,
      jumpY: 5.5,
      attackDuration: 1.35,
      impactAtFrac: 0.56,
      projectileCount: 0,
      projectileColor: 0xf97316,
    },
    {
      id: "censer-sweep",
      kind: "sweep",
      minPhase: 1,
      nameSv: "Rökelse-Svep",
      nameEn: "Censer Flail Sweep",
      telegraphSv: "🔥 SVINGAR RÖKELSEKARET — SLÅ FÖR KONTRING!",
      telegraphEn: "🔥 WINDING CENSER FLAIL — HIT TO COUNTER!",
      impactSv: "🔥 ELDKLOT FRÅN RÖKELSEKARET!",
      impactEn: "🔥 BLAZING CENSER ORBS INCOMING!",
      lungeZ: 12,
      jumpY: 1.5,
      attackDuration: 1.45,
      impactAtFrac: 0.45,
      projectileCount: 3,
      projectileColor: 0xf97316,
    },
    {
      id: "sonic-bell",
      kind: "sonic",
      minPhase: 2,
      nameSv: "Klockdån",
      nameEn: "Sonic Bell Toll",
      telegraphSv: "🔔 LADDAR KLOCKDÅN — SLÅ FÖR KONTRING!",
      telegraphEn: "🔔 CHARGING SONIC BELL — HIT TO COUNTER!",
      impactSv: "🔔 CHOCKVÅG FRÅN KATEDRALSKLOCKAN!",
      impactEn: "🔔 SONIC BELL SHOCKWAVE!",
      lungeZ: 8,
      jumpY: 2.0,
      attackDuration: 1.5,
      impactAtFrac: 0.42,
      projectileCount: 3,
      projectileColor: 0xfacc15,
    },
  ],
  "scrap-robot": [
    {
      id: "scrap-pounce",
      kind: "lunge",
      minPhase: 1,
      nameSv: "Skrothoppet",
      nameEn: "Leaping Pounce Slam",
      telegraphSv: "⚡ SKROTROBOTEN LADDAR HOPP — SLÅ FÖR KONTRING!",
      telegraphEn: "⚡ THE SCRAP ROBOT IS ABOUT TO LEAP — HIT TO COUNTER!",
      impactSv: "💥 SKROTROBOTEN KROSSAR MARKEN!",
      impactEn: "💥 SCRAP ROBOT SLAM!",
      lungeZ: 27,
      jumpY: 15.5,
      attackDuration: 1.4,
      impactAtFrac: 0.58,
      projectileCount: 0,
      projectileColor: 0xa3e635,
    },
    {
      id: "toxic-boulders",
      kind: "ranged",
      minPhase: 1,
      nameSv: "Gift-Klippkast",
      nameEn: "Toxic Boulder Toss",
      telegraphSv: "☣️ KASTAR GIFTSTEN — SLÅ FÖR KONTRING!",
      telegraphEn: "☣️ WINDING TOXIC BOULDER — HIT TO COUNTER!",
      impactSv: "☣️ GIFTMOLN MOT UTSLAGET!",
      impactEn: "☣️ TOXIC BOULDERS INCOMING!",
      lungeZ: 9,
      jumpY: 2.0,
      attackDuration: 1.45,
      impactAtFrac: 0.44,
      projectileCount: 3,
      projectileColor: 0x84cc16,
    },
    {
      id: "jaw-stomp",
      kind: "sweep",
      minPhase: 2,
      nameSv: "Skrotkrossen",
      nameEn: "Scrap Crusher",
      telegraphSv: "⛏️ PROFESSORN GÅR BÄRSÄRK — SLÅ FÖR KONTRING!",
      telegraphEn: "⛏️ THE PROFESSOR GOES WILD — HIT TO COUNTER!",
      impactSv: "💥 SKROTROBOTEN SLÄPPER LOSS EN SKROTVÅG!",
      impactEn: "💥 SCRAP ROBOT SHOCKWAVE!",
      lungeZ: 22,
      jumpY: 6.0,
      attackDuration: 1.5,
      impactAtFrac: 0.52,
      projectileCount: 4,
      projectileColor: 0xa3e635,
    },
  ],
  "mega-robot": [
    {
      id: "thruster-lunge",
      kind: "lunge",
      minPhase: 1,
      nameSv: "Turbo-Ramning",
      nameEn: "Jet-Thruster Lunge",
      telegraphSv: "⚡ LADDAR TURBO-UTFALL — SLÅ FÖR KONTRING!",
      telegraphEn: "⚡ CHARGING JET LUNGE — HIT TO COUNTER!",
      impactSv: "💥 MEGA-ROBOTEN RAMMAR ARENAN!",
      impactEn: "💥 MEGA-ROBOT JET SLAM!",
      lungeZ: 29,
      jumpY: 4.0,
      attackDuration: 1.3,
      impactAtFrac: 0.54,
      projectileCount: 0,
      projectileColor: 0x38bdf8,
    },
    {
      id: "plasma-sweep",
      kind: "beam",
      minPhase: 1,
      nameSv: "Plasmalaser-Svep",
      nameEn: "Plasma Laser Sweep",
      telegraphSv: "⚡ LADDAR PLASMALASER — SLÅ FÖR KONTRING!",
      telegraphEn: "⚡ CHARGING PLASMA LASER — HIT TO COUNTER!",
      impactSv: "⚡ PLASMALASER SVEPER ARENAN!",
      impactEn: "⚡ PLASMA LASER SWEEP!",
      lungeZ: 6,
      jumpY: 1.0,
      attackDuration: 1.65,
      impactAtFrac: 0.45,
      projectileCount: 0,
      projectileColor: 0x38bdf8,
      beamColor: 0x38bdf8,
    },
    {
      id: "missile-barrage",
      kind: "barrage",
      minPhase: 2,
      nameSv: "Raket-Salva",
      nameEn: "Missile Barrage",
      telegraphSv: "🚀 LÅSER RAKETER — SLÅ FÖR KONTRING!",
      telegraphEn: "🚀 LOCKING MISSILES — HIT TO COUNTER!",
      impactSv: "🚀 PLASMARAKETER PÅ VÄG!",
      impactEn: "🚀 PLASMA MISSILE BARRAGE!",
      lungeZ: 5,
      jumpY: 2.5,
      attackDuration: 1.55,
      impactAtFrac: 0.38,
      projectileCount: 5,
      projectileColor: 0x38bdf8,
    },
  ],
  "fire-dragon": [
    {
      id: "dive-pass",
      kind: "lunge",
      minPhase: 1,
      nameSv: "Störtflygning",
      nameEn: "Swooping Dive-Pass",
      telegraphSv: "🐉 DRAKEN STIGER FÖR STÖRTDYK — SLÅ FÖR KONTRING!",
      telegraphEn: "🐉 DRAGON RISING TO DIVE — HIT TO COUNTER!",
      impactSv: "🔥 ELDDRAKEN STÖRTDYKER!",
      impactEn: "🔥 FIRE DRAGON DIVE-PASS!",
      lungeZ: 34,
      jumpY: 18.0,
      attackDuration: 1.45,
      impactAtFrac: 0.58,
      projectileCount: 0,
      projectileColor: 0xf97316,
    },
    {
      id: "inferno-breath",
      kind: "breath",
      minPhase: 1,
      nameSv: "Eldsprut",
      nameEn: "Inferno Breath",
      telegraphSv: "🔥 DRAKEN ANDAS IN ELD — SLÅ FÖR KONTRING!",
      telegraphEn: "🔥 INHALING INFERNO BREATH — HIT TO COUNTER!",
      impactSv: "🔥 ELDSPRUT ÖVER DALEN!",
      impactEn: "🔥 INFERNO BREATH UNLEASHED!",
      lungeZ: 10,
      jumpY: 4.5,
      attackDuration: 1.65,
      impactAtFrac: 0.42,
      projectileCount: 4,
      projectileColor: 0xf97316,
      beamColor: 0xf97316,
    },
    {
      id: "wing-gale",
      kind: "sweep",
      minPhase: 2,
      nameSv: "Vingstorm",
      nameEn: "Wing Gale Slam",
      telegraphSv: "🌪️ DRAKEN LADDAR VINGSTORM — SLÅ FÖR KONTRING!",
      telegraphEn: "🌪️ CHARGING WING GALE — HIT TO COUNTER!",
      impactSv: "🌪️ ELDSTORM FRÅN VINGSLAGEN!",
      impactEn: "🌪️ BLAZING WING GALE!",
      lungeZ: 18,
      jumpY: 8.5,
      attackDuration: 1.45,
      impactAtFrac: 0.5,
      projectileCount: 3,
      projectileColor: 0xef4444,
    },
  ],
  "kraken-ship": [
    {
      id: "galleon-ram",
      kind: "lunge",
      minPhase: 1,
      nameSv: "Krakens Ramning",
      nameEn: "Galleon Ram Surge",
      telegraphSv: "🌊 SKEPPET LADDAR RAMNING — SLÅ FÖR KONTRING!",
      telegraphEn: "🌊 GALLEON CHARGING RAM — HIT TO COUNTER!",
      impactSv: "💥 KRAKEN-SKEPPET RAMMAR VÅGORNA!",
      impactEn: "💥 KRAKEN GALLEON RAM SURGE!",
      lungeZ: 28,
      jumpY: 5.0,
      attackDuration: 1.45,
      impactAtFrac: 0.56,
      projectileCount: 0,
      projectileColor: 0x2dd4bf,
    },
    {
      id: "broadside-cannons",
      kind: "ranged",
      minPhase: 1,
      nameSv: "Bredsidesalva",
      nameEn: "Broadside Cannon Barrage",
      telegraphSv: "💣 LADDAR KANONERNA — SLÅ FÖR KONTRING!",
      telegraphEn: "💣 LOADING BROADSIDES — HIT TO COUNTER!",
      impactSv: "💣 KANONKULOR FRÅN SKEPPET!",
      impactEn: "💣 BROADSIDE CANNON BARRAGE!",
      lungeZ: 8,
      jumpY: 2.0,
      attackDuration: 1.5,
      impactAtFrac: 0.4,
      projectileCount: 4,
      projectileColor: 0xf59e0b,
    },
    {
      id: "tentacle-slam",
      kind: "sweep",
      minPhase: 2,
      nameSv: "Tentakelslag",
      nameEn: "Abyssal Tentacle Slam",
      telegraphSv: "🐙 TENTAKLERNA RESER SIG — SLÅ FÖR KONTRING!",
      telegraphEn: "🐙 TENTACLES RISING — HIT TO COUNTER!",
      impactSv: "🌊 FLODVÅG FRÅN DJUPHAVET!",
      impactEn: "🌊 ABYSSAL TENTACLE TSUNAMI!",
      lungeZ: 16,
      jumpY: 4.0,
      attackDuration: 1.45,
      impactAtFrac: 0.52,
      projectileCount: 3,
      projectileColor: 0x2dd4bf,
    },
  ],
};

export function createInitialBossAi(): BossAiSnapshot {
  return {
    state: "intro",
    stateTime: 0,
    stateDuration: 1.45,
    currentAttack: null,
    attackImpactFired: false,
    introSlamFired: false,
    shieldActive: false,
    shieldTimer: 0,
    patrolX: 0,
    patrolTargetX: 0,
    attackIndex: 0,
  };
}

export function pickNextBossAttack(
  bossId: BossId,
  phase: 1 | 2 | 3,
  attackIndex: number,
): BossAttackDef {
  const pool = BOSS_ATTACKS[bossId].filter((a) => a.minPhase <= phase);
  return pool[attackIndex % pool.length] ?? BOSS_ATTACKS[bossId][0];
}

export function getProwlDuration(phase: 1 | 2 | 3, kids: boolean): number {
  if (kids) {
    return phase === 1 ? 5.6 : phase === 2 ? 4.4 : 3.5;
  }
  return phase === 1 ? 4.3 : phase === 2 ? 3.2 : 2.3;
}

export function getTelegraphDuration(phase: 1 | 2 | 3, kids: boolean): number {
  if (kids) {
    return phase === 1 ? 3.0 : phase === 2 ? 2.65 : 2.35;
  }
  return phase === 1 ? 2.2 : phase === 2 ? 1.85 : 1.6;
}

export function getStaggerDuration(kids: boolean): number {
  return kids ? 4.6 : 3.9;
}

export function getPatrolAmplitude(phase: 1 | 2 | 3, kids: boolean): number {
  const base = phase === 1 ? 6.2 : phase === 2 ? 10.5 : 13.8;
  return kids ? base * 0.72 : base;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

export function computeBossPose(
  bossId: BossId,
  ai: BossAiSnapshot,
  phase: 1 | 2 | 3,
  elapsed: number,
  flinch: number,
  aimHeading: number,
  kids: boolean,
): BossPose {
  const phaseSpeed = phase === 1 ? 1.0 : phase === 2 ? 1.55 : 2.15;
  const kidsDamp = kids ? 0.85 : 1.0;
  const t = Math.max(0, Math.min(1, ai.stateTime / Math.max(0.001, ai.stateDuration)));

  // Baseline alive breathing & prowling pose
  const strideCycle = elapsed * (1.85 * phaseSpeed * kidsDamp);
  const breath = Math.sin(elapsed * 2.1 * phaseSpeed);
  let offsetX = ai.patrolX;
  let offsetY =
    bossId === "fire-dragon"
      ? Math.sin(elapsed * 1.55 * phaseSpeed - 0.85) * 1.65 + 1.2
      : Math.abs(Math.sin(strideCycle)) * (phase === 1 ? 0.9 : 1.45);
  let offsetZ = Math.sin(elapsed * 0.85 * phaseSpeed) * (phase === 1 ? 1.8 : 3.2);

  // Subtle lean toward player/aim
  let rotY = Math.max(-0.32, Math.min(0.32, -offsetX * 0.018 + aimHeading * 0.25));
  let rotX = Math.sin(elapsed * 1.2 * phaseSpeed) * 0.04;
  let rotZ = Math.sin(strideCycle) * (phase === 1 ? 0.055 : 0.085);

  let leftArmZ = Math.sin(strideCycle) * 0.22;
  let rightArmZ = -Math.sin(strideCycle) * 0.22;
  let leftArmX = Math.cos(strideCycle) * 0.16;
  let rightArmX = -Math.cos(strideCycle) * 0.16;
  let wingSweepY = Math.cos(elapsed * 1.55 * phaseSpeed) * 0.12;
  let headYaw = Math.sin(elapsed * 1.25 * phaseSpeed) * 0.22 + rotY * 0.45;
  let headPitch = Math.sin(elapsed * 1.8 * phaseSpeed) * 0.06;
  let jawOpen = Math.max(0, Math.sin(elapsed * 2.3 * phaseSpeed)) * 0.24;
  let corePulseScale = 1 + Math.sin(elapsed * 4.8 * phaseSpeed) * (phase === 3 ? 0.22 : 0.13);
  let emissiveBoost = phase === 1 ? 1.0 : phase === 2 ? 1.55 : 2.15;
  let flailSwing = Math.sin(elapsed * 2.0 * phaseSpeed) * 0.42;
  let clapperSwing = Math.sin(elapsed * 2.4 * phaseSpeed) * 0.34;
  let tentacleBoost = 1.0;
  let hullRoll = Math.sin(elapsed * 1.35 * phaseSpeed) * 0.08;
  let hullPitch = Math.cos(elapsed * 1.1 * phaseSpeed) * 0.04;

  if (bossId === "fire-dragon") {
    const flap = Math.sin(elapsed * 1.55 * phaseSpeed);
    leftArmZ = flap * 0.24;
    rightArmZ = -flap * 0.24;
  }

  // State-specific dramatic poses
  if (ai.state === "intro") {
    const e = easeOutCubic(t);
    if (bossId === "bell-titan") {
      // Drops from cathedral sky and slams down at t=0.62
      const drop = Math.min(1, t / 0.62);
      offsetY = (1 - drop * drop) * 34;
      offsetZ = (1 - e) * -10;
      rotX = t > 0.62 ? Math.sin(((t - 0.62) / 0.38) * Math.PI) * 0.18 : -0.14 * (1 - drop);
      leftArmZ = 0.55 * (1 - e) + 0.15;
      rightArmZ = -0.55 * (1 - e) - 0.15;
      clapperSwing = Math.sin(t * 24) * 0.7;
    } else if (bossId === "fire-dragon") {
      // Swoops down from high valley sky with huge wing flare
      offsetY = (1 - e) * 40 + 1.2;
      offsetZ = (1 - e) * -36;
      rotX = (1 - e) * 0.34 - Math.sin(t * Math.PI) * 0.18;
      leftArmZ = Math.sin(t * Math.PI * 2.5) * 0.42;
      rightArmZ = -leftArmZ;
      wingSweepY = (1 - e) * 0.38;
      jawOpen = 0.55 * Math.sin(t * Math.PI);
    } else if (bossId === "scrap-robot" || bossId === "kraken-ship") {
      // Rises menacingly from courtyard / abyssal sea
      offsetY = (1 - e) * -26;
      rotX = (1 - e) * -0.22;
      hullPitch = (1 - e) * -0.35;
      tentacleBoost = 2.2;
      leftArmZ = 0.45 * Math.sin(t * Math.PI);
      rightArmZ = -0.45 * Math.sin(t * Math.PI);
      jawOpen = 0.5 * Math.sin(t * Math.PI);
    } else {
      // Mega-Robot powers up from crouch
      offsetY = (1 - e) * -13;
      rotX = (1 - e) * 0.25;
      leftArmZ = (1 - e) * -0.4 + Math.sin(t * Math.PI) * 0.45;
      rightArmZ = -leftArmZ;
      emissiveBoost = 0.4 + e * 1.9;
    }
    corePulseScale = 1.15 + Math.sin(t * Math.PI) * 0.3;
  } else if (ai.state === "telegraph" && ai.currentAttack) {
    // Clear wind-up: boss rears back, raises weapons/wings, glows intensely
    const w = easeInOutQuad(t);
    const tremor = Math.sin(elapsed * 34) * 0.35 * w;
    offsetX += tremor;
    offsetZ = -7.5 * w; // Pulls back before lunging!
    rotX = -0.22 * w;
    emissiveBoost *= 1.55 + w * 0.9;
    corePulseScale = 1.2 + Math.sin(elapsed * 18) * 0.22;

    if (ai.currentAttack.kind === "lunge") {
      if (bossId === "fire-dragon") {
        offsetY += w * 14.5;
        leftArmZ = 0.45 * w;
        rightArmZ = -0.45 * w;
        wingSweepY = 0.28 * w;
      } else if (bossId === "scrap-robot") {
        // Deep crouch before giant leap!
        offsetY = -4.5 * w;
        rotX = 0.24 * w;
      } else {
        offsetY += w * 2.5;
      }
      leftArmZ = 0.62 * w;
      rightArmZ = -0.62 * w;
      leftArmX = -0.48 * w;
      rightArmX = -0.48 * w;
      jawOpen = 0.55 * w;
      hullPitch = -0.22 * w;
    } else if (ai.currentAttack.kind === "beam" || ai.currentAttack.kind === "breath" || ai.currentAttack.kind === "sonic") {
      // Chest/head charge-up
      offsetY += w * 2.2;
      rotX = -0.26 * w;
      leftArmZ = 0.48 * w;
      rightArmZ = -0.48 * w;
      jawOpen = 0.72 * w;
      clapperSwing = Math.sin(elapsed * 22) * 0.65 * w;
    } else {
      // Sweep / ranged / barrage wind-up
      rotY += 0.34 * w;
      rightArmZ = -0.78 * w;
      rightArmX = -0.45 * w;
      leftArmZ = 0.35 * w;
      flailSwing = -0.85 * w;
      hullRoll = 0.22 * w;
      tentacleBoost = 2.1;
    }
  } else if (ai.state === "attack" && ai.currentAttack) {
    const atk = ai.currentAttack;
    const imp = atk.impactAtFrac;
    // Fast forward strike to impactAtFrac, brief hold, slight recoil
    const strikeCurve =
      t < imp
        ? easeOutCubic(t / imp)
        : 1 - 0.18 * easeInOutQuad((t - imp) / Math.max(0.01, 1 - imp));

    offsetZ = -7.5 * (1 - strikeCurve) + atk.lungeZ * strikeCurve;

    if (atk.kind === "lunge") {
      const arc = Math.sin(Math.min(1, t / imp) * Math.PI);
      offsetY = arc * atk.jumpY + (t >= imp ? -1.4 * Math.sin(((t - imp) / (1 - imp)) * Math.PI) : 0);
      rotX = -0.22 * (1 - strikeCurve) + 0.3 * strikeCurve;
      leftArmZ = 0.62 * (1 - strikeCurve) - 0.35 * strikeCurve;
      rightArmZ = -0.62 * (1 - strikeCurve) + 0.35 * strikeCurve;
      leftArmX = -0.48 * (1 - strikeCurve) + 0.65 * strikeCurve;
      rightArmX = -0.48 * (1 - strikeCurve) + 0.65 * strikeCurve;
      jawOpen = 0.68;
      hullPitch = 0.26 * strikeCurve;
      tentacleBoost = 2.6;
    } else if (atk.kind === "beam" || atk.kind === "breath") {
      // Sweeping head/torso from left to right!
      const sweep = Math.sin((t - 0.5) * Math.PI) * 0.42;
      rotY += sweep;
      headYaw = sweep * 1.1;
      rotX = 0.12;
      jawOpen = 0.85;
      emissiveBoost *= 2.4;
      corePulseScale = 1.38 + Math.sin(elapsed * 26) * 0.16;
    } else if (atk.kind === "sonic") {
      rotX = 0.18 * strikeCurve;
      clapperSwing = Math.sin(elapsed * 32) * 0.95;
      emissiveBoost *= 2.2;
    } else {
      // Sweep / ranged / barrage follow-through
      rotY += 0.34 * (1 - strikeCurve) - 0.38 * strikeCurve;
      rightArmZ = -0.78 * (1 - strikeCurve) + 0.45 * strikeCurve;
      rightArmX = -0.45 * (1 - strikeCurve) + 0.58 * strikeCurve;
      flailSwing = Math.sin(t * Math.PI * 2.2) * 1.15;
      hullRoll = -0.24 * strikeCurve;
      tentacleBoost = 2.8;
    }
    emissiveBoost *= 1.35;
  } else if (ai.state === "recover") {
    // Smoothly return from attack depth back to patrol depth
    const r = easeInOutQuad(t);
    const prevZ = ai.currentAttack ? ai.currentAttack.lungeZ * 0.82 : 12;
    offsetZ = prevZ * (1 - r);
    rotX = 0.14 * (1 - r);
    leftArmZ *= 0.6;
    rightArmZ *= 0.6;
  } else if (ai.state === "stagger") {
    // Boss drops/kneels stunned! Exposed critical window!
    const dropIn = Math.min(1, t / 0.14);
    const riseOut = t > 0.86 ? (t - 0.86) / 0.14 : 0;
    const stunWeight = easeOutCubic(dropIn) * (1 - easeInOutQuad(riseOut));
    const wobble = Math.sin(elapsed * 11) * 0.08 * stunWeight;

    offsetY = -6.2 * stunWeight;
    offsetZ = -4.5 * stunWeight;
    rotX = 0.34 * stunWeight;
    rotZ = wobble + 0.12 * stunWeight;
    leftArmZ = -0.42 * stunWeight;
    rightArmZ = 0.42 * stunWeight;
    leftArmX = 0.38 * stunWeight;
    rightArmX = 0.38 * stunWeight;
    headPitch = 0.32 * stunWeight;
    headYaw = Math.sin(elapsed * 7) * 0.28 * stunWeight;
    jawOpen = 0.48 * stunWeight;
    hullRoll = 0.18 * stunWeight + wobble;
    emissiveBoost = 0.45 + Math.abs(Math.sin(elapsed * 14)) * 0.6;
    corePulseScale = 1.25 + Math.sin(elapsed * 12) * 0.18;
  } else if (ai.state === "phaseTransition") {
    // Epic roar + rear back + shockwave eruption!
    const pulse = Math.sin(t * Math.PI);
    const shake = Math.sin(elapsed * 38) * 0.6 * pulse;
    offsetX += shake;
    offsetY += pulse * 5.2;
    offsetZ = -6.0 * pulse;
    rotX = -0.3 * pulse;
    leftArmZ = 0.82 * pulse;
    rightArmZ = -0.82 * pulse;
    wingSweepY = 0.38 * pulse;
    jawOpen = 0.9 * pulse;
    clapperSwing = Math.sin(elapsed * 28) * 0.9 * pulse;
    tentacleBoost = 3.0;
    emissiveBoost *= 2.4 + pulse * 1.4;
    corePulseScale = 1.45 + Math.sin(elapsed * 20) * 0.2;
  }

  // Apply physical flinch recoil on top of any active state
  if (flinch > 0) {
    offsetZ -= flinch * 3.2;
    rotX -= flinch * 0.18;
    rotZ += Math.sin(elapsed * 45) * flinch * 0.08;
    jawOpen = Math.min(1.0, jawOpen + flinch * 0.4);
    emissiveBoost += flinch * 1.8;
  }

  // Add subtle breathing when idle/prowling
  offsetY += breath * 0.25;

  return {
    offsetX,
    offsetY,
    offsetZ,
    rotX,
    rotY,
    rotZ,
    leftArmZ,
    rightArmZ,
    leftArmX,
    rightArmX,
    wingSweepY,
    headYaw,
    headPitch,
    jawOpen,
    corePulseScale,
    emissiveBoost,
    flailSwing,
    clapperSwing,
    tentacleBoost,
    hullRoll,
    hullPitch,
  };
}

