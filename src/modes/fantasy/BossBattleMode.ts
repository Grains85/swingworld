import type { HqFrame, HqMgProp, HqSource } from "./course/hq/hqHole";
import { buildMiniGameHqHole } from "../shared/hqMiniGame";
import * as THREE from "three";
import { BossFraming } from "./bossFraming";
import { resolveBossSweep, type BossSweepState } from "./bossHit";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { getProfileForgiveness, isKidsMode, onPlayerProfileChange } from "../../core/playerProfile";
import { ballOffsetNdcX } from "../../core/ballOffset";
import { getLocale, L, onLocaleChange } from "../../i18n/index";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planThrough, planToRest, type RollToRest } from "../../physics/clickShot";
import { firstSeen, groundUnderPointer, pointerRay, type ClickSpot } from "../shared/clickPoint";
import { CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle, type AtmospherePreset } from "../../core/atmosphere";
import { createGolfBall, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { getGolfLaunchOptions } from "./course/golfLaunchOptions";
import { ShotTracer3D, TRACER_PALETTE } from "./course/shotTracer";
import { FantasyFxSystem } from "./fantasyFx";
import {
  buildBellTitanArena,
  buildBellTitanModel,
  buildDragonArena,
  buildFireDragonModel,
  buildKrakenArena,
  buildKrakenShipModel,
  buildMegaRobotModel,
  buildRobotArena,
  buildScrapRobotArena,
  buildScrapRobotModel,
  type BossAnimParts,
} from "./bossModels";
import {
  computeBossPose,
  createInitialBossAi,
  getPatrolAmplitude,
  getProwlDuration,
  getStaggerDuration,
  getTelegraphDuration,
  pickNextBossAttack,
  type BossAiSnapshot,
  type BossAttackDef,
} from "./bossAi";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsTarget } from "../../ui/kidsResult";

export type BossId = "bell-titan" | "scrap-robot" | "mega-robot" | "fire-dragon" | "kraken-ship";

type ZoneKey = "crown" | "left" | "right" | "core";

type WeakZoneDef = {
  key: ZoneKey;
  labelSv: string;
  labelEn: string;
  hintSv: string;
  hintEn: string;
  localOffset: [number, number, number];
  radiusKids: number;
  radiusAdult: number;
};

type BossDef = {
  id: BossId;
  icon: string;
  shortSv: string;
  shortEn: string;
  nameSv: string;
  nameEn: string;
  subtitleSv: string;
  subtitleEn: string;
  distanceM: number;
  hpKids: number;
  hpAdult: number;
  accentHex: string;
  accentColor: number;
  skyTop: number;
  skyHorizon: number;
  fogColor: number;
  groundColor: number;
  bodyCenterY: number;
  bodyMaxY: number;
  bodyRadius: number;
  zones: WeakZoneDef[];
};

export const BOSS_DEFS: BossDef[] = [
  {
    id: "bell-titan",
    icon: "🔔",
    shortSv: "Klock-Titan",
    shortEn: "Bell-Titan",
    nameSv: "Klock-Titanen",
    nameEn: "Cathedral Bell-Titan",
    subtitleSv: "Förstörd Katedralgård",
    subtitleEn: "Ruined Cathedral Courtyard",
    distanceM: 94,
    hpKids: 1050,
    hpAdult: 1750,
    accentHex: "#f97316",
    accentColor: 0xf97316,
    skyTop: 0x07171f,
    skyHorizon: 0x1c424a,
    fogColor: 0x11272e,
    groundColor: 0x262d36,
    bodyCenterY: 23,
    bodyMaxY: 53,
    bodyRadius: 23,
    zones: [
      { key: "core", labelSv: "Katedralsklockan", labelEn: "Cathedral Bell Core", hintSv: "MITT I KLOCKAN", hintEn: "BELL CORE", localOffset: [0, 19.5, 9.2], radiusKids: 7.4, radiusAdult: 5.0 },
      { key: "crown", labelSv: "Hornkrona & Mask", labelEn: "Horned Skull Crown", hintSv: "HÖG LOBB", hintEn: "HIGH LOB", localOffset: [0, 36.5, 6.2], radiusKids: 7.0, radiusAdult: 4.7 },
      { key: "left", labelSv: "Krossande Stenklo", labelEn: "Crushing Stone Claw", hintSv: "VÄNSTER", hintEn: "LEFT AIM", localOffset: [-19.5, 13.5, 10.5], radiusKids: 6.8, radiusAdult: 4.6 },
      { key: "right", labelSv: "Flammande Rökelsekar", labelEn: "Flaming Censer Flail", hintSv: "HÖGER", hintEn: "RIGHT AIM", localOffset: [21.0, 12.5, 10.5], radiusKids: 6.8, radiusAdult: 4.6 },
    ],
  },
  {
    id: "scrap-robot",
    icon: "🔩",
    shortSv: "Skrotis",
    shortEn: "Scrap",
    nameSv: "Professor Mullvads Skrotrobot",
    nameEn: "Professor Mole's Scrap Robot",
    subtitleSv: "Månbelyst trädgård",
    subtitleEn: "Moonlit garden",
    distanceM: 96,
    hpKids: 1050,
    hpAdult: 1750,
    accentHex: "#a3e635",
    accentColor: 0xa3e635,
    skyTop: 0x0f0b24,
    skyHorizon: 0x3b1d5e,
    fogColor: 0x1e1533,
    groundColor: 0x20321e,
    bodyCenterY: 24,
    bodyMaxY: 50,
    bodyRadius: 21,
    zones: [
      { key: "crown", labelSv: "Professor Mullvads hytt", labelEn: "Professor Mole's cab", hintSv: "HÖG LOBB", hintEn: "HIGH LOB", localOffset: [0, 42.5, 5.2], radiusKids: 7.2, radiusAdult: 4.8 },
      { key: "left", labelSv: "Vänster Kabel-Axel", labelEn: "Left Cable Shoulder", hintSv: "VÄNSTER", hintEn: "LEFT AIM", localOffset: [-19.0, 29.0, 5.0], radiusKids: 6.8, radiusAdult: 4.6 },
      { key: "right", labelSv: "Höger Kabel-Axel", labelEn: "Right Cable Shoulder", hintSv: "HÖGER", hintEn: "RIGHT AIM", localOffset: [19.0, 29.0, 5.0], radiusKids: 6.8, radiusAdult: 4.6 },
      { key: "core", labelSv: "Ångpannan", labelEn: "The boiler", hintSv: "LÅG STINGER", hintEn: "LOW STINGER", localOffset: [0, 24.4, 8.8], radiusKids: 7.4, radiusAdult: 5.0 },
    ],
  },
  {
    id: "mega-robot",
    icon: "🤖",
    shortSv: "Robot",
    shortEn: "Robot",
    nameSv: "Mega-Roboten MK-IX",
    nameEn: "Mega-Robot MK-IX",
    subtitleSv: "Vulkanisk Reaktorarena",
    subtitleEn: "Volcanic Reactor Arena",
    distanceM: 96,
    hpKids: 1000,
    hpAdult: 1650,
    accentHex: "#38bdf8",
    accentColor: 0x38bdf8,
    skyTop: 0x0b1528,
    skyHorizon: 0x6b2d1a,
    fogColor: 0x26181c,
    groundColor: 0x272a33,
    bodyCenterY: 24,
    bodyMaxY: 51,
    bodyRadius: 21,
    zones: [
      { key: "crown", labelSv: "Radarkrona & Visir", labelEn: "Radar & Visor Crown", hintSv: "HÖG LOBB", hintEn: "HIGH LOB", localOffset: [0, 44.0, 4.5], radiusKids: 7.0, radiusAdult: 4.7 },
      { key: "left", labelSv: "Vänster Robotkanon", labelEn: "Left Cannon", hintSv: "VÄNSTER", hintEn: "LEFT AIM", localOffset: [-21.0, 23.5, 9.5], radiusKids: 6.8, radiusAdult: 4.6 },
      { key: "right", labelSv: "Höger Robotkanon", labelEn: "Right Cannon", hintSv: "HÖGER", hintEn: "RIGHT AIM", localOffset: [21.0, 23.5, 9.5], radiusKids: 6.8, radiusAdult: 4.6 },
      { key: "core", labelSv: "Plasmakärna", labelEn: "Plasma Turbine Core", hintSv: "LÅG STINGER", hintEn: "LOW STINGER", localOffset: [0, 28.8, 8.8], radiusKids: 7.4, radiusAdult: 5.0 },
    ],
  },
  {
    id: "fire-dragon",
    icon: "🐉",
    shortSv: "Drake",
    shortEn: "Dragon",
    nameSv: "Elddraken Ignis",
    nameEn: "Fire Dragon Ignis",
    subtitleSv: "Stormens Drakdal",
    subtitleEn: "Storm Dragon Valley",
    distanceM: 92,
    hpKids: 1100,
    hpAdult: 1850,
    accentHex: "#f97316",
    accentColor: 0xf97316,
    skyTop: 0x161c24,
    skyHorizon: 0x9aa4a6,
    fogColor: 0x5c666b,
    groundColor: 0x262c22,
    bodyCenterY: 27,
    bodyMaxY: 50,
    bodyRadius: 28,
    zones: [
      { key: "crown", labelSv: "Drakskalle & Horn", labelEn: "Dragon Skull & Horns", hintSv: "HÖG LOBB", hintEn: "HIGH LOB", localOffset: [0, 45.2, 6.5], radiusKids: 7.4, radiusAdult: 5.0 },
      { key: "left", labelSv: "Vänster Vingknoge", labelEn: "Left Wing Knuckle", hintSv: "VÄNSTER", hintEn: "LEFT AIM", localOffset: [-34.0, 45.5, 2.5], radiusKids: 7.4, radiusAdult: 5.0 },
      { key: "right", labelSv: "Höger Vingknoge", labelEn: "Right Wing Knuckle", hintSv: "HÖGER", hintEn: "RIGHT AIM", localOffset: [34.0, 45.5, 2.5], radiusKids: 7.4, radiusAdult: 5.0 },
      { key: "core", labelSv: "Bröstpansar", labelEn: "Armored Chest", hintSv: "LÅG STINGER", hintEn: "LOW STINGER", localOffset: [0, 27.0, 5.2], radiusKids: 7.8, radiusAdult: 5.2 },
    ],
  },
  {
    id: "kraken-ship",
    icon: "🏴‍☠️",
    shortSv: "Kraken",
    shortEn: "Kraken",
    nameSv: "Kraken-Skeppet",
    nameEn: "Kraken Galleon",
    subtitleSv: "Stormens Djuphav",
    subtitleEn: "Abyssal Storm Sea",
    distanceM: 98,
    hpKids: 1150,
    hpAdult: 1900,
    accentHex: "#2dd4bf",
    accentColor: 0x2dd4bf,
    skyTop: 0x061326,
    skyHorizon: 0x134e4a,
    fogColor: 0x0a2530,
    groundColor: 0x092438,
    bodyCenterY: 22,
    bodyMaxY: 51,
    bodyRadius: 23,
    zones: [
      { key: "crown", labelSv: "Mastkorgens Fyr", labelEn: "Crow's Nest Beacon", hintSv: "HÖG LOBB", hintEn: "HIGH LOB", localOffset: [0, 45.5, 2.5], radiusKids: 7.0, radiusAdult: 4.7 },
      { key: "left", labelSv: "Vänster Tentakel", labelEn: "Left Kraken Tentacle", hintSv: "VÄNSTER", hintEn: "LEFT AIM", localOffset: [-22.0, 22.0, 7.5], radiusKids: 6.9, radiusAdult: 4.7 },
      { key: "right", labelSv: "Höger Tentakel", labelEn: "Right Kraken Tentacle", hintSv: "HÖGER", hintEn: "RIGHT AIM", localOffset: [22.0, 22.0, 7.5], radiusKids: 6.9, radiusAdult: 4.7 },
      { key: "core", labelSv: "Förbannad Galjonsskalle", labelEn: "Cursed Skull Figurehead", hintSv: "LÅG STINGER", hintEn: "LOW STINGER", localOffset: [0, 15.5, 13.0], radiusKids: 7.5, radiusAdult: 5.1 },
    ],
  },
];

type ZoneRuntime = {
  def: WeakZoneDef;
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  glowDisc: THREE.Mesh;
  badgeSprite: THREE.Sprite;
  worldPos: THREE.Vector3;
  previousWorldPos: THREE.Vector3;
  baseLocal: THREE.Vector3;
  flashTimer: number;
  isActiveWeakness: boolean;
};

type ShockwaveEntry = {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
};

type DebrisEntry = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
};

type BossProjectile = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  gravity: number;
  colorHex: number;
  age: number;
  maxAge: number;
  isRing?: boolean;
};

type BossShotStats = {
  damage: number;
  hitType: "crit" | "zone" | "body" | "miss";
  zoneName: string;
  carryM: number;
  ballSpeedMs: number;
  ballSpeedMph: number;
  launchDeg: number;
  offlineM: number;
  peakHeightM: number;
};

type PlayerScore = {
  name: string;
  damage: number;
  shots: number;
  hits: number;
  crits: number;
};

const MAX_TRACERS = 4;
const STYLE_ID = "swingworld-boss-battle-style";

const BOSS_CSS = [
  "body.bb-active [data-hint], body.bb-active [data-topbar]{display:none !important;}",
  ".bb-hud{position:fixed;inset:0;pointer-events:none;z-index:19;font-family:'SF Pro Display','Segoe UI',system-ui,-apple-system,sans-serif;color:#f8fafc;user-select:none;}",
  ".bb-top-left{position:fixed;top:12px;left:12px;display:flex;flex-direction:column;gap:8px;pointer-events:auto;max-width:min(410px,calc(27vw - 16px));}",
  ".bb-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}",
  ".bb-btn{appearance:none;border:1px solid rgba(255,255,255,0.16);background:rgba(8,14,26,0.86);color:#f1f5f9;font-weight:800;font-size:12px;padding:7px 12px;border-radius:10px;cursor:pointer;backdrop-filter:blur(12px);transition:transform 0.12s,background 0.15s,border-color 0.15s;box-shadow:0 6px 18px rgba(0,0,0,0.42);}",
  ".bb-btn:hover{background:rgba(255,255,255,0.16);transform:translateY(-1px);}",
  ".bb-menu-btn{height:42px;min-width:108px;padding:0 15px;display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:8px;background:rgba(15,24,36,0.88);border:1px solid rgba(148,163,184,0.28);backdrop-filter:blur(12px);color:rgba(241,245,249,0.94);font-size:0.84rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;box-shadow:0 6px 20px rgba(0,0,0,0.42);}",
  ".bb-menu-btn:hover{background:rgba(28,46,68,0.95);border-color:rgba(56,189,248,0.58);color:#fff;transform:none;}",
  ".bb-boss-tabs{display:flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:12px;background:rgba(8,14,26,0.84);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(14px);box-shadow:0 8px 24px rgba(0,0,0,0.45);max-width:100%;}",
  ".bb-boss-tab{appearance:none;border:1px solid transparent;background:transparent;color:#cbd5e1;font-weight:800;font-size:12px;padding:5px 9px;border-radius:8px;cursor:pointer;transition:all 0.14s;white-space:nowrap;}",
  ".bb-boss-tab:hover{background:rgba(255,255,255,0.1);color:#fff;}",
  ".bb-boss-tab.active{background:linear-gradient(135deg,#f97316,#ef4444);color:#fff;border-color:rgba(254,215,170,0.55);box-shadow:0 0 14px rgba(249,115,22,0.5);}",
  ".bb-player-bar{display:flex;gap:5px;align-items:center;}",
  ".bb-pcount-seg{display:flex;gap:2px;padding:3px;border-radius:10px;background:rgba(8,14,26,0.82);border:1px solid rgba(255,255,255,0.12);}",
  ".bb-pcount-btn{appearance:none;border:none;background:transparent;color:#94a3b8;font-weight:800;font-size:12.5px;padding:4px 7px;border-radius:7px;cursor:pointer;}",
  ".bb-pcount-btn.active{background:#38bdf8;color:#05101d;}",
  ".bb-p-chip{padding:4px 9px;border-radius:9px;background:rgba(8,14,26,0.8);border:1px solid rgba(255,255,255,0.12);font-size:12.5px;font-weight:800;color:#cbd5e1;font-variant-numeric:tabular-nums;}",
  ".bb-p-chip.active{border-color:#facc15;color:#fef08a;background:rgba(250,204,21,0.16);box-shadow:0 0 12px rgba(250,204,21,0.28);}",
  ".bb-boss-bar{position:fixed;top:14px;left:50%;transform:translateX(-50%);width:min(640px,44vw);padding:10px 16px 11px;border-radius:18px;background:rgba(8,13,24,0.88);border:1.5px solid rgba(249,115,22,0.45);backdrop-filter:blur(16px);box-shadow:0 16px 42px rgba(0,0,0,0.58);pointer-events:auto;box-sizing:border-box;}",
  ".bb-boss-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:7px;}",
  ".bb-boss-title-wrap{display:flex;align-items:center;gap:8px;min-width:0;}",
  ".bb-boss-name{font-size:18px;font-weight:900;letter-spacing:0.03em;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".bb-phase-badge{font-size:12.5px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;padding:3px 9px;border-radius:999px;background:rgba(56,189,248,0.2);border:1px solid rgba(56,189,248,0.5);color:#7dd3fc;white-space:nowrap;}",
  ".bb-phase-badge.p2{background:rgba(249,115,22,0.24);border-color:rgba(251,146,60,0.65);color:#fdba74;}",
  ".bb-phase-badge.p3{background:rgba(239,68,68,0.28);border-color:rgba(248,113,113,0.75);color:#fecaca;animation:bbPulse 1s infinite;}",
  ".bb-hp-num{font-size:14px;font-weight:900;color:#fde68a;font-variant-numeric:tabular-nums;white-space:nowrap;}",
  ".bb-hp-track{position:relative;height:16px;border-radius:999px;background:rgba(255,255,255,0.09);border:1px solid rgba(255,255,255,0.14);overflow:hidden;}",
  ".bb-hp-trail{position:absolute;inset:0 auto 0 0;background:rgba(254,240,138,0.78);border-radius:999px;transition:width 0.65s ease;}",
  ".bb-hp-fill{position:absolute;inset:0 auto 0 0;background:linear-gradient(90deg,#dc2626 0%,#f97316 55%,#facc15 100%);border-radius:999px;transition:width 0.24s ease;box-shadow:0 0 14px rgba(249,115,22,0.55);}",
  ".bb-weak-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:3px 10px;margin-top:7px;font-size:12px;font-weight:800;}",
  ".bb-weak-pill{display:inline-flex;align-items:center;gap:6px;color:#fde047;letter-spacing:0.02em;min-width:0;}",
  ".bb-dist-pill{color:#94a3b8;font-variant-numeric:tabular-nums;white-space:nowrap;}",
  ".bb-top-right{position:fixed;top:12px;right:12px;display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:auto;}",
  ".bb-zone-card{width:248px;padding:10px 12px;border-radius:16px;background:rgba(8,13,24,0.84);border:1.5px solid rgba(56,189,248,0.28);backdrop-filter:blur(14px);box-shadow:0 12px 32px rgba(0,0,0,0.48);}",
  ".bb-zone-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12.5px;font-weight:900;letter-spacing:0.09em;text-transform:uppercase;color:#94a3b8;}",
  ".bb-zone-list{display:flex;flex-direction:column;gap:4px;}",
  ".bb-zone-item{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:9px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.06);font-size:12px;font-weight:700;color:#cbd5e1;}",
  ".bb-zone-item.active{background:rgba(250,204,21,0.16);border-color:rgba(250,204,21,0.65);color:#fef08a;box-shadow:0 0 12px rgba(250,204,21,0.22);}",
  ".bb-zone-tag{font-size:12px;font-weight:900;padding:2px 6px;border-radius:6px;background:rgba(56,189,248,0.18);color:#7dd3fc;}",
  ".bb-zone-item.active .bb-zone-tag{background:#facc15;color:#0a0f1a;}",
  ".bb-callout{position:fixed;top:162px;left:50%;transform:translateX(-50%) scale(0.9);padding:11px 26px;border-radius:999px;background:rgba(8,14,26,0.92);border:2px solid #facc15;color:#fff;font-weight:900;font-size:22px;letter-spacing:0.03em;box-shadow:0 16px 40px rgba(0,0,0,0.6);opacity:0;transition:opacity 0.2s,transform 0.22s;pointer-events:none;white-space:nowrap;}",
  ".bb-callout.show{opacity:1;transform:translateX(-50%) scale(1);}",
  ".bb-callout.crit{border-color:#facc15;color:#fef08a;box-shadow:0 0 32px rgba(250,204,21,0.5);}",
  ".bb-callout.phase{border-color:#f97316;color:#fed7aa;box-shadow:0 0 34px rgba(249,115,22,0.55);}",
  ".bb-callout.counter{border-color:#38bdf8;color:#fef08a;background:rgba(12,24,44,0.95);box-shadow:0 0 38px rgba(56,189,248,0.62);}",
  ".bb-callout.danger{border-color:#ef4444;color:#fecaca;background:rgba(36,10,14,0.92);box-shadow:0 0 34px rgba(239,68,68,0.55);}",
  ".bb-boss-bar.p2{border-color:rgba(249,115,22,0.78);box-shadow:0 16px 46px rgba(249,115,22,0.22);}",
  ".bb-boss-bar.p3{border-color:rgba(239,68,68,0.88);box-shadow:0 16px 52px rgba(239,68,68,0.34);}",
  ".bb-ai-banner{display:none;margin-top:7px;padding:5px 12px;border-radius:10px;font-size:12px;font-weight:900;letter-spacing:0.06em;text-transform:uppercase;text-align:center;}",
  ".bb-ai-banner.show{display:block;}",
  ".bb-ai-banner.telegraph{background:linear-gradient(90deg,rgba(220,38,38,0.34),rgba(249,115,22,0.38),rgba(220,38,38,0.34));border:1px solid rgba(251,146,60,0.85);color:#fef08a;animation:bbPulse 0.55s infinite;}",
  ".bb-ai-banner.stagger{background:rgba(250,204,21,0.24);border:1px solid rgba(250,204,21,0.85);color:#fef08a;box-shadow:0 0 18px rgba(250,204,21,0.32);}",
  ".bb-ai-banner.phase{background:rgba(239,68,68,0.28);border:1px solid rgba(248,113,113,0.85);color:#fecaca;}",
  ".bb-impact-flash{position:fixed;inset:0;pointer-events:none;z-index:18;opacity:0;background:radial-gradient(ellipse at center,transparent 48%,rgba(239,68,68,0.52) 100%);transition:opacity 0.14s ease-out;}",
  ".bb-impact-flash.show{opacity:1;}",
  ".bb-telemetry{position:fixed;left:50%;transform:translateX(-50%);bottom:14px;width:min(1120px,calc(100vw - 36px));display:grid;grid-template-columns:1.35fr repeat(6,1fr);gap:8px;padding:10px 14px;border-radius:18px;background:rgba(7,12,24,0.88);border:1.5px solid rgba(249,115,22,0.34);backdrop-filter:blur(16px);box-shadow:0 16px 40px rgba(0,0,0,0.58);pointer-events:auto;align-items:center;}",
  ".bb-metric{display:flex;flex-direction:column;gap:2px;padding:5px 9px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.07);}",
  ".bb-metric.primary{background:rgba(249,115,22,0.16);border-color:rgba(251,146,60,0.45);}",
  ".bb-metric-label{font-size:12px;font-weight:800;letter-spacing:0.09em;text-transform:uppercase;color:#94a3b8;}",
  ".bb-metric-val{font-size:22px;font-weight:900;line-height:1.05;color:#f8fafc;font-variant-numeric:tabular-nums;}",
  ".bb-metric.primary .bb-metric-val{color:#fde047;}",
  ".bb-metric-sub{font-size:12.5px;font-weight:700;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".bb-victory{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(4,8,18,0.72);backdrop-filter:blur(8px);z-index:25;pointer-events:auto;opacity:0;visibility:hidden;transition:opacity 0.3s ease;}",
  ".bb-victory.show{opacity:1;visibility:visible;}",
  ".bb-victory-card{width:min(560px,92vw);padding:26px 28px;border-radius:24px;background:linear-gradient(160deg,rgba(15,23,42,0.96),rgba(10,16,32,0.96));border:2px solid rgba(250,204,21,0.55);box-shadow:0 28px 80px rgba(0,0,0,0.72);text-align:center;}",
  ".bb-victory-kicker{font-size:12px;font-weight:900;letter-spacing:0.16em;text-transform:uppercase;color:#facc15;margin-bottom:4px;}",
  ".bb-victory-title{font-size:32px;font-weight:900;color:#fff;margin:0 0 16px;}",
  ".bb-victory-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px;}",
  ".bb-vstat{padding:10px 8px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);}",
  ".bb-vstat-l{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#94a3b8;}",
  ".bb-vstat-v{font-size:22px;font-weight:900;color:#fef08a;margin-top:3px;font-variant-numeric:tabular-nums;}",
  ".bb-v-players{display:flex;flex-direction:column;gap:5px;margin-bottom:18px;}",
  ".bb-v-prow{display:flex;justify-content:space-between;padding:6px 12px;border-radius:10px;background:rgba(255,255,255,0.05);font-size:13px;font-weight:800;color:#e2e8f0;}",
  ".bb-v-actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;}",
  ".bb-v-btn{appearance:none;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.1);color:#fff;font-weight:900;font-size:14px;padding:11px 22px;border-radius:12px;cursor:pointer;transition:transform 0.14s,filter 0.14s;}",
  ".bb-v-btn:hover{transform:translateY(-1px);filter:brightness(1.1);}",
  ".bb-v-btn.primary{background:linear-gradient(135deg,#f97316,#facc15);color:#090d16;border-color:#fde047;box-shadow:0 0 24px rgba(250,204,21,0.42);}",
  "@keyframes bbPulse{0%,100%{transform:scale(1);}50%{transform:scale(1.06);}}",
].join("\n");

function ensureBossStyle(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = BOSS_CSS;
  document.head.appendChild(st);
}


function createArenaFloorTexture(baseHex: number, stripeHex: number, glowHex: number): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  const base = new THREE.Color(baseHex);
  const stripe = new THREE.Color(stripeHex);
  const glow = new THREE.Color(glowHex);
  ctx.fillStyle = "#" + base.getHexString();
  ctx.fillRect(0, 0, 512, 512);

  // Mowed fairway / arena distance stripes
  ctx.fillStyle = "#" + stripe.getHexString();
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(0, y, 512, 32);
  }
  // Center leading lines toward boss
  ctx.strokeStyle = "rgba(" + Math.round(glow.r * 255) + "," + Math.round(glow.g * 255) + "," + Math.round(glow.b * 255) + ",0.22)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 8);
  return tex;
}

function createZoneBadgeTexture(text: string, isActive: boolean): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 84;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, 320, 84);

  const r = 20;
  ctx.fillStyle = isActive ? "rgba(18, 12, 4, 0.9)" : "rgba(8, 16, 30, 0.82)";
  ctx.strokeStyle = isActive ? "#facc15" : "#38bdf8";
  ctx.lineWidth = isActive ? 5 : 3.5;
  ctx.beginPath();
  ctx.roundRect(8, 10, 304, 64, r);
  ctx.fill();
  ctx.stroke();

  ctx.font = "900 28px 'SF Pro Display','Segoe UI',system-ui,sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = isActive ? "#fef08a" : "#e0f2fe";
  ctx.fillText(text, 160, 43);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class BossBattleMode implements GameMode, HqSource {
  readonly id = "boss-battle" as const;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private readonly framing = new BossFraming();

  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly fx: FantasyFxSystem;
  private readonly shake = new CameraShake();

  private readonly envGroup = new THREE.Group();
  private readonly bossRoot = new THREE.Group();
  private readonly zonesGroup = new THREE.Group();
  private readonly effectsGroup = new THREE.Group();
  private readonly tracerGroup = new THREE.Group();

  private readonly ballMesh: THREE.Mesh;
  private ballState: BallState | null = null;
  private roll: RollToRest | null = null;
  private readonly prevBallPos = new THREE.Vector3();
  private inFlight = false;
  private flightHold: {
    ball: BallState | null;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    zones: Map<ZoneRuntime, THREE.Vector3>;
    weight: number;
    releaseTime: number;
    released: boolean;
  } | null = null;
  private readonly bossSweep: BossSweepState = { bodyPoint: null };
  private bossSweepBall: BallState | null = null;
  private aimHeading = 0;
  private flightTime = 0;
  private resetTimer = 0;

  private activeBossIdx = 0;
  private bossHp = 1000;
  private bossMaxHp = 1000;
  private bossPhase: 1 | 2 | 3 = 1;
  private bossDefeated = false;
  private defeatTimer = 0;
  private bossFlinch = 0;
  private bossRoarTimer = 0;
  private elapsed = 0;

  private activeZoneIndex = 0;
  private zones: ZoneRuntime[] = [];
  private tracers: ShotTracer3D[] = [];
  private activeTracer: ShotTracer3D | null = null;
  private activeTracerPts: THREE.Vector3[] = [];
  private shockwaves: ShockwaveEntry[] = [];
  private debris: DebrisEntry[] = [];
  private projectiles: BossProjectile[] = [];

  // Multi-phase Boss AI & dynamic arena VFX
  private bossAi: BossAiSnapshot = createInitialBossAi();
  private rimLight: THREE.DirectionalLight | null = null;
  private bossGlowLight: THREE.PointLight | null = null;
  private arenaFog: THREE.FogExp2 | null = null;
  private atmosphere: AtmosphereHandle | null = null;
  private telegraphRing: THREE.Mesh | null = null;
  private shieldMesh: THREE.Mesh | null = null;
  private beamMesh: THREE.Mesh | null = null;
  private baseEmissiveIntensities: number[] = [];
  private impactFlashTimer = 0;
  private defeatStageTwoFired = false;
  private readonly tmpZoneLocal = new THREE.Vector3();

  // Animated boss sub-parts references
  private bossAnimParts: BossAnimParts = {};

  // Shot & multiplayer stats
  private playerCount = 1;
  private currentPlayer = 0;
  private players: PlayerScore[] = [];
  private totalShots = 0;
  private totalHits = 0;
  private totalCrits = 0;
  private bestShotDmg = 0;
  private missStreak = 0;
  private magnetTargetZone: ZoneRuntime | null = null;
  private lastShotStats: BossShotStats | null = null;
  private shotPeakY = 0;
  private shotBallSpeedMs = 0;
  private shotLaunchDeg = 0;

  // HUD elements
  private hudRoot: HTMLDivElement | null = null;
  private calloutEl: HTMLDivElement | null = null;
  private calloutTimer = 0;
  private victoryEl: HTMLDivElement | null = null;
  private hpFillEl: HTMLDivElement | null = null;
  private hpTrailEl: HTMLDivElement | null = null;
  private hpNumEl: HTMLSpanElement | null = null;
  private bossBarEl: HTMLDivElement | null = null;
  private bossNameEl: HTMLSpanElement | null = null;
  private phaseBadgeEl: HTMLSpanElement | null = null;
  private aiBannerEl: HTMLDivElement | null = null;
  private impactFlashEl: HTMLDivElement | null = null;
  private weakPillEl: HTMLSpanElement | null = null;
  private distPillEl: HTMLSpanElement | null = null;
  private zoneListEl: HTMLDivElement | null = null;
  private playerChipsEl: HTMLDivElement | null = null;
  private telemetryEl: HTMLDivElement | null = null;

  private unsubLocale: (() => void) | null = null;
  private unsubProfile: (() => void) | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private disposed = false;

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 650);
    this.camera.position.set(0, 2.8, 10.4);
    this.camera.lookAt(0, 21.8, -94);
    this.framing.install(this.camera);

    this.aaa = createAaaSceneHandle(this.scene, "stadium-twilight");
    this.fx = new FantasyFxSystem(this.scene);

    this.scene.add(this.envGroup);
    this.scene.add(this.bossRoot);
    this.scene.add(this.zonesGroup);
    // debris and other short-lived effects are not surfaces to aim at
    this.effectsGroup.userData.ignoreClick = true;
    this.scene.add(this.effectsGroup);
    this.scene.add(this.tracerGroup);

    this.ballMesh = createGolfBall(0.11);
    this.ballMesh.position.set(0, 0.14, 0);
    this.scene.add(this.ballMesh);

    const launchOpts = getGolfLaunchOptions();
    this.playerCount = Math.max(1, Math.min(4, launchOpts.playerCount || 1));
    this.initPlayers();

    ensureBossStyle();
    this.buildHud();
    this.loadBoss(0);

    this.unsubLocale = onLocaleChange(() => this.refreshHudLabels());
    this.unsubProfile = onPlayerProfileChange(() => {
      this.loadBoss(this.activeBossIdx);
    });

    if (typeof window !== "undefined") {
      this.keyHandler = (e: KeyboardEvent) => {
        if (this.disposed) return;
        if (e.key === "1") this.loadBoss(0);
        else if (e.key === "2") this.loadBoss(1);
        else if (e.key === "3") this.loadBoss(2);
        else if (e.key === "4") this.loadBoss(3);
        else if (e.key === "5") this.loadBoss(4);
      };
      window.addEventListener("keydown", this.keyHandler);
    }
  }

  private get bossDef(): BossDef {
    return BOSS_DEFS[this.activeBossIdx] ?? BOSS_DEFS[0];
  }

  private initPlayers(): void {
    this.players = [];
    for (let i = 0; i < this.playerCount; i++) {
      this.players.push({
        name: L(`Spelare ${i + 1}`, `Player ${i + 1}`),
        damage: 0,
        shots: 0,
        hits: 0,
        crits: 0,
      });
    }
    this.currentPlayer = 0;
  }

  private setPlayerCount(count: number): void {
    this.playerCount = Math.max(1, Math.min(4, count));
    this.initPlayers();
    this.syncPlayerUi();
  }

  private loadBoss(index: number): void {
    this.activeBossIdx = ((index % BOSS_DEFS.length) + BOSS_DEFS.length) % BOSS_DEFS.length;
    const def = this.bossDef;
    const kids = isKidsMode();

    this.bossMaxHp = kids ? def.hpKids : def.hpAdult;
    this.bossHp = this.bossMaxHp;
    this.bossPhase = 1;
    this.bossDefeated = false;
    this.defeatTimer = 0;
    this.defeatStageTwoFired = false;
    this.bossFlinch = 0;
    this.bossRoarTimer = 0;
    this.impactFlashTimer = 0;
    this.bossAi = createInitialBossAi();
    this.activeZoneIndex = 0;

    this.flightHold = null;
    this.totalShots = 0;
    this.totalHits = 0;
    this.totalCrits = 0;
    this.bestShotDmg = 0;
    this.missStreak = 0;
    this.magnetTargetZone = null;
    this.lastShotStats = null;
    this.initPlayers();

    this.clearTracers();
    this.clearEffects();
    this.resetBallToTee();

    this.rebuildArenaAndBoss(def);
    this.rebuildTargetZones(def);
    this.hideVictory();
    this.refreshHudLabels();
    this.syncBossBarUi();
    this.syncTelemetryUi();
    this.syncPlayerUi();

    this.camera.position.set(0, 2.8, 10.4);
    this.camera.lookAt(0, 21.8, -def.distanceM);
    this.framing.reset();
    this.frameBoss(0);
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
      disposeObject3D(child);
    }
  }

  private clearTracers(): void {
    for (const tr of this.tracers) {
      this.tracerGroup.remove(tr.group);
      tr.dispose();
    }
    this.tracers = [];
    this.activeTracer = null;
    this.activeTracerPts = [];
  }

  private clearEffects(): void {
    for (const sw of this.shockwaves) {
      this.effectsGroup.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      (sw.mesh.material as THREE.Material).dispose();
    }
    this.shockwaves = [];
    for (const d of this.debris) {
      this.effectsGroup.remove(d.mesh);
      d.mesh.geometry.dispose();
      (d.mesh.material as THREE.Material).dispose();
    }
    this.debris = [];
    for (const p of this.projectiles) {
      this.effectsGroup.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.projectiles = [];
  }

  private rebuildArenaAndBoss(def: BossDef): void {
    this.clearGroup(this.envGroup);
    this.clearGroup(this.bossRoot);
    this.bossAnimParts = { emissiveMats: [] };

    // Procedural multi-layered storm/embers boss sky dome + jagged horizon rim
    this.arenaFog = new THREE.FogExp2(def.fogColor, def.id === "fire-dragon" ? 0.00155 : 0.0019);
    this.scene.fog = this.arenaFog;
    this.atmosphere?.dispose();
    const bossAtmoMap: Record<string, AtmospherePreset> = {
      "bell-titan": "boss-cathedral",
      "scrap-robot": "boss-scrap",
      "mega-robot": "boss-robot",
      "fire-dragon": "boss-dragon",
      "kraken-ship": "boss-kraken",
    };
    // kids: bright midday blue sky instead of the dusk/storm boss skies
    this.atmosphere = createAtmosphere(this.scene, isKidsMode() ? "sunny-countryside" : bossAtmoMap[def.id] ?? "boss-cathedral", {
      radius: 430,
      centerZ: -45,
    });

    // Arena lights
    const hemi = new THREE.HemisphereLight(0xdbeafe, def.groundColor, 1.05);
    this.envGroup.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.1);
    keyLight.position.set(35, 65, 30);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 260;
    keyLight.shadow.camera.left = -75;
    keyLight.shadow.camera.right = 75;
    keyLight.shadow.camera.top = 75;
    keyLight.shadow.camera.bottom = -75;
    this.envGroup.add(keyLight);

    const rimLight = new THREE.DirectionalLight(def.accentColor, 1.35);
    rimLight.position.set(-40, 42, -def.distanceM - 40);
    this.envGroup.add(rimLight);
    this.rimLight = rimLight;

    const bossGlow = new THREE.PointLight(def.accentColor, 11.5, 120, 1.35);
    bossGlow.position.set(0, 24, -def.distanceM + 20);
    this.envGroup.add(bossGlow);
    this.bossGlowLight = bossGlow;

    // Tee deck & hitting mat
    this.buildTeeBay();

    // Arena floor & themed environment
    const stripeCol = new THREE.Color(def.groundColor).multiplyScalar(1.18).getHex();
    const floorTex = createArenaFloorTexture(def.groundColor, stripeCol, def.accentColor);
    const floorGeo = new THREE.PlaneGeometry(180, 260);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex ?? undefined,
      color: floorTex ? 0xffffff : def.groundColor,
      roughness: def.id === "kraken-ship" ? 0.42 : 0.86,
      metalness: def.id === "kraken-ship" ? 0.28 : 0.08,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, -0.05, -105);
    floorMesh.receiveShadow = true;
    this.envGroup.add(floorMesh);

    // Subtle distance marker lines at 50m & 85m
    for (const dist of [50, 85]) {
      const lineGeo = new THREE.PlaneGeometry(42, 0.35);
      lineGeo.rotateX(-Math.PI / 2);
      const lineMat = new THREE.MeshBasicMaterial({
        color: def.accentColor,
        transparent: true,
        opacity: 0.28,
      });
      const line = new THREE.Mesh(lineGeo, lineMat);
      line.position.set(0, 0.02, -dist);
      this.envGroup.add(line);
    }

    // Build boss-specific arena props & giant 3D boss model
    this.bossRoot.position.set(0, 0, -def.distanceM);
    this.bossRoot.rotation.set(0, 0, 0);

    if (def.id === "bell-titan") {
      buildBellTitanArena(this.envGroup, this.bossAnimParts, def.distanceM);
      buildBellTitanModel(this.bossRoot, this.bossAnimParts);
    } else if (def.id === "scrap-robot") {
      buildScrapRobotArena(this.envGroup, this.bossAnimParts, def.distanceM);
      buildScrapRobotModel(this.bossRoot, this.bossAnimParts);
    } else if (def.id === "mega-robot") {
      buildRobotArena(this.envGroup, this.bossAnimParts, def.distanceM);
      buildMegaRobotModel(this.bossRoot, this.bossAnimParts);
    } else if (def.id === "fire-dragon") {
      buildDragonArena(this.envGroup, this.bossAnimParts, def.distanceM);
      buildFireDragonModel(this.bossRoot, this.bossAnimParts);
    } else {
      buildKrakenArena(this.envGroup, this.bossAnimParts, def.distanceM);
      buildKrakenShipModel(this.bossRoot, this.bossAnimParts);
    }

    // Record baseline emissive intensities so phase/telegraph flares scale naturally
    this.baseEmissiveIntensities = (this.bossAnimParts.emissiveMats ?? []).map((m) => m.emissiveIntensity || 1.0);

    // 3D Telegraph Charge Ring mounted on bossRoot (glows during attack wind-up)
    const teleGeo = new THREE.RingGeometry(def.bodyRadius * 0.65, def.bodyRadius * 0.85, 48);
    const teleMat = new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.telegraphRing = new THREE.Mesh(teleGeo, teleMat);
    this.telegraphRing.position.set(0, def.bodyCenterY, 10.5);
    this.telegraphRing.visible = false;
    this.bossRoot.add(this.telegraphRing);

    // 3D Phase 2/3 Energy Shield Sphere mounted on bossRoot
    const shieldGeo = new THREE.IcosahedronGeometry(def.bodyRadius * 1.15, 1);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: def.accentColor,
      transparent: true,
      opacity: 0.22,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.shieldMesh.position.set(0, def.bodyCenterY, 1.5);
    this.shieldMesh.visible = false;
    this.bossRoot.add(this.shieldMesh);

    // 3D Sweeping Laser / Flame-Breath Cone mounted on bossRoot
    const beamLen = def.distanceM + 8;
    const beamGeo = new THREE.ConeGeometry(def.id === "fire-dragon" ? 9.5 : 3.2, beamLen, 20, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, beamLen * 0.5);
    const beamMat = new THREE.MeshBasicMaterial({
      color: def.id === "fire-dragon" ? 0xf97316 : 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beamMesh = new THREE.Mesh(beamGeo, beamMat);
    this.beamMesh.position.set(0, def.bodyCenterY + 5, 7);
    this.beamMesh.visible = false;
    this.bossRoot.add(this.beamMesh);
  }

  private buildTeeBay(): void {
    const bay = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.16, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.25 }),
    );
    deck.position.set(0, -0.02, 0.3);
    deck.receiveShadow = true;
    bay.add(deck);

    const matBase = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.05, 1.75),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 }),
    );
    matBase.position.set(0, 0.07, 0);
    bay.add(matBase);

    const matTurf = new THREE.Mesh(
      new THREE.BoxGeometry(1.98, 0.025, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x1e7a3b, roughness: 0.85 }),
    );
    matTurf.position.set(0, 0.105, 0);
    matTurf.receiveShadow = true;
    bay.add(matTurf);

    // Glowing tee trim strip
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(6.9, 0.06, 0.12),
      new THREE.MeshStandardMaterial({ color: this.bossDef.accentColor, emissive: this.bossDef.accentColor, emissiveIntensity: 1.4 }),
    );
    trim.position.set(0, 0.06, -1.9);
    bay.add(trim);

    this.envGroup.add(bay);
  }

  private rebuildTargetZones(def: BossDef): void {
    this.clearGroup(this.zonesGroup);
    this.zones = [];
    const kids = isKidsMode();

    def.zones.forEach((zDef, idx) => {
      const r = (kids ? zDef.radiusKids : zDef.radiusAdult) * 0.62;
      const g = new THREE.Group();
      const baseLocal = new THREE.Vector3(zDef.localOffset[0], zDef.localOffset[1], zDef.localOffset[2]);
      g.position.set(baseLocal.x, baseLocal.y, -def.distanceM + baseLocal.z + 3.6);

      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const outerRing = new THREE.Mesh(new THREE.RingGeometry(r * 0.88, r * 1.0, 36), outerMat);
      g.add(outerRing);

      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const innerRing = new THREE.Mesh(new THREE.RingGeometry(r * 0.42, r * 0.49, 28), innerMat);
      g.add(innerRing);

      const glowMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.05,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 28), glowMat);
      g.add(glowDisc);

      const badgeMat = new THREE.SpriteMaterial({ transparent: true, depthTest: false, opacity: 0.92 });
      const badgeSprite = new THREE.Sprite(badgeMat);
      badgeSprite.scale.set(11.0, 2.7, 1);
      badgeSprite.position.set(0, r + 1.85, 0);
      g.add(badgeSprite);

      this.zonesGroup.add(g);
      this.zones.push({
        def: zDef,
        group: g,
        outerRing,
        innerRing,
        glowDisc,
        badgeSprite,
        worldPos: g.position.clone(),
        previousWorldPos: g.position.clone(),
        baseLocal,
        flashTimer: 0,
        isActiveWeakness: idx === this.activeZoneIndex,
      });
    });

    this.refreshZoneVisuals();
  }

  private refreshZoneVisuals(): void {
    const def = this.bossDef;
    this.zones.forEach((z, idx) => {
      z.isActiveWeakness = idx === this.activeZoneIndex;
      const color = z.isActiveWeakness ? 0xfacc15 : 0x38bdf8;
      (z.outerRing.material as THREE.MeshBasicMaterial).color.setHex(color);
      (z.glowDisc.material as THREE.MeshBasicMaterial).color.setHex(color);
      (z.glowDisc.material as THREE.MeshBasicMaterial).opacity = z.isActiveWeakness ? 0.08 : 0.035;

      const hint = getLocale() === "en" ? z.def.hintEn : z.def.hintSv;
      const badgeText = z.isActiveWeakness ? `×2 ${hint} · ${def.distanceM}m` : hint;
      const oldMap = z.badgeSprite.material.map;
      if (oldMap) oldMap.dispose();
      const newMap = createZoneBadgeTexture(badgeText, z.isActiveWeakness);
      z.badgeSprite.material.map = newMap;
      z.badgeSprite.material.needsUpdate = true;
    });
    this.syncZoneListUi();
    this.syncBossBarUi();
  }

  private spawnShockwave(pos: THREE.Vector3, colorHex: number, maxScale = 16, maxAge = 0.65): void {
    const geo = new THREE.RingGeometry(0.65, 1.0, 32);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    this.effectsGroup.add(mesh);
    this.shockwaves.push({ mesh, age: 0, maxAge, maxScale });
  }

  private spawnDebrisBurst(pos: THREE.Vector3, colorHex: number, count = 24, speed = 22): void {
    for (let i = 0; i < count; i++) {
      const geo = i % 2 === 0 ? new THREE.OctahedronGeometry(0.55 + Math.random() * 0.7, 0) : new THREE.BoxGeometry(0.8, 0.5, 0.9);
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0xfacc15 : colorHex,
        emissive: i % 2 === 0 ? colorHex : 0xf97316,
        emissiveIntensity: 1.4,
        roughness: 0.35,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      this.effectsGroup.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * Math.PI * 0.6;
      const spd = speed * (0.45 + Math.random() * 0.85);
      this.debris.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(ang) * Math.cos(elev) * spd, Math.sin(elev) * spd + 8, Math.sin(ang) * Math.cos(elev) * spd),
        rotVel: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9),
        age: 0,
        maxAge: 1.1 + Math.random() * 0.9,
      });
    }
  }

  private buildHud(): void {
    if (typeof document === "undefined") return;
    const root = document.createElement("div");
    root.className = "bb-hud";

    root.innerHTML = [
      '<div class="bb-top-left">',
      '  <div class="bb-row">',
      '    <button class="bb-btn bb-menu-btn" data-bb-menu type="button">← Meny</button>',
      '    <div class="bb-boss-tabs" data-bb-tabs></div>',
      '  </div>',
      '  <div class="bb-player-bar">',
      '    <div class="bb-pcount-seg" data-bb-pcount>',
      '      <button class="bb-pcount-btn active" data-p="1" type="button">1P</button>',
      '      <button class="bb-pcount-btn" data-p="2" type="button">2P</button>',
      '      <button class="bb-pcount-btn" data-p="3" type="button">3P</button>',
      '      <button class="bb-pcount-btn" data-p="4" type="button">4P</button>',
      '    </div>',
      '    <div class="bb-row" data-bb-pchips></div>',
      '  </div>',
      '</div>',

      '<div class="bb-impact-flash" data-bb-impact-flash></div>',
      '<div class="bb-boss-bar" data-bb-boss-bar>',
      '  <div class="bb-boss-head">',
      '    <div class="bb-boss-title-wrap">',
      '      <span class="bb-boss-name" data-bb-name>Mega-Roboten MK-IX</span>',
      '      <span class="bb-phase-badge" data-bb-phase>FAS 1</span>',
      '    </div>',
      '    <span class="bb-hp-num" data-bb-hp-num>1000 / 1000 HP</span>',
      '  </div>',
      '  <div class="bb-hp-track">',
      '    <div class="bb-hp-trail" data-bb-hp-trail style="width:100%"></div>',
      '    <div class="bb-hp-fill" data-bb-hp-fill style="width:100%"></div>',
      '  </div>',
      '  <div class="bb-weak-row">',
      '    <span class="bb-weak-pill" data-bb-weak>🎯 AKTIV SVAGHET: Antennkrona (HÖG LOBB) · ×2 SKADA!</span>',
      '    <span class="bb-dist-pill" data-bb-dist>110 m</span>',
      '  </div>',
      '  <div class="bb-ai-banner" data-bb-ai-banner></div>',
      '</div>',

      '<div class="bb-top-right">',
      '  <div class="bb-row">',
      '    <button class="bb-btn" data-bb-restart type="button">↻ Börja om</button>',
      '  </div>',
      '  <div class="bb-zone-card">',
      '    <div class="bb-zone-head"><span data-bb-zhead>TRÄFFZONER</span><span data-bb-mode-tag>BARN</span></div>',
      '    <div class="bb-zone-list" data-bb-zlist></div>',
      '  </div>',
      '</div>',

      '<div class="bb-callout" data-bb-callout></div>',
      '<button class="kids-balldata-toggle" data-bb-kids-bd type="button">↗ ' + L("Slagdata", "Ball Data") + ' ⌃</button>',
      '<div class="bb-telemetry" data-bb-telemetry></div>',

      '<div class="bb-victory" data-bb-victory>',
      '  <div class="bb-victory-card">',
      '    <div class="bb-victory-kicker" data-bb-vkicker>BOSS BESEGRAD!</div>',
      '    <h2 class="bb-victory-title" data-bb-vtitle>Mega-Roboten MK-IX</h2>',
      '    <div class="bb-victory-grid" data-bb-vgrid></div>',
      '    <div class="bb-v-players" data-bb-vplayers></div>',
      '    <div class="bb-v-actions">',
      '      <button class="bb-v-btn primary" data-bb-vnext type="button">Nästa Boss →</button>',
      '      <button class="bb-v-btn" data-bb-vreplay type="button">Spela igen</button>',
      '      <button class="bb-v-btn" data-bb-vmenu type="button">Meny</button>',
      '    </div>',
      '  </div>',
      '</div>',
    ].join("");

    document.body.appendChild(root);
    this.hudRoot = root;

    this.calloutEl = root.querySelector("[data-bb-callout]");
    this.victoryEl = root.querySelector("[data-bb-victory]");
    this.hpFillEl = root.querySelector("[data-bb-hp-fill]");
    this.hpTrailEl = root.querySelector("[data-bb-hp-trail]");
    this.hpNumEl = root.querySelector("[data-bb-hp-num]");
    this.bossBarEl = root.querySelector("[data-bb-boss-bar]");
    this.bossNameEl = root.querySelector("[data-bb-name]");
    this.phaseBadgeEl = root.querySelector("[data-bb-phase]");
    this.aiBannerEl = root.querySelector("[data-bb-ai-banner]");
    this.impactFlashEl = root.querySelector("[data-bb-impact-flash]");
    this.weakPillEl = root.querySelector("[data-bb-weak]");
    this.distPillEl = root.querySelector("[data-bb-dist]");
    this.zoneListEl = root.querySelector("[data-bb-zlist]");
    this.playerChipsEl = root.querySelector("[data-bb-pchips]");
    this.telemetryEl = root.querySelector("[data-bb-telemetry]");

    const bindClick = (sel: string, fn: () => void) => {
      const el = root.querySelector(sel);
      if (!el) return;
      el.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        fn();
      });
    };

    for (const sel of [".bb-top-left", ".bb-top-right", ".bb-telemetry", ".bb-victory"]) {
      root.querySelector(sel)?.addEventListener("pointerdown", (e) => e.stopPropagation());
    }
    bindClick("[data-bb-menu]", () => this.returnToMenu());
    bindClick("[data-bb-kids-bd]", () => {
      const open = this.telemetryEl?.classList.toggle("kids-open") ?? false;
      const btn = root.querySelector("[data-bb-kids-bd]");
      if (btn) btn.textContent = "↗ " + L("Slagdata", "Ball Data") + (open ? " ⌄" : " ⌃");
    });
    bindClick("[data-bb-restart]", () => this.loadBoss(this.activeBossIdx));
    bindClick("[data-bb-vnext]", () => this.loadBoss(this.activeBossIdx + 1));
    bindClick("[data-bb-vreplay]", () => this.loadBoss(this.activeBossIdx));
    bindClick("[data-bb-vmenu]", () => this.returnToMenu());

    root.querySelectorAll<HTMLButtonElement>("[data-bb-pcount] button").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        const p = Number(btn.dataset.p || 1);
        this.setPlayerCount(p);
      });
    });

    this.renderBossTabs();
  }

  private renderBossTabs(): void {
    const tabsEl = this.hudRoot?.querySelector("[data-bb-tabs]");
    if (!tabsEl) return;
    tabsEl.innerHTML = "";
    const en = getLocale() === "en";
    BOSS_DEFS.forEach((b, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "bb-boss-tab" + (idx === this.activeBossIdx ? " active" : "");
      btn.textContent = `${b.icon} ${en ? b.shortEn : b.shortSv}`;
      btn.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        this.loadBoss(idx);
      });
      tabsEl.appendChild(btn);
    });
  }

  private refreshHudLabels(): void {
    if (!this.hudRoot) return;
    const menuBtn = this.hudRoot.querySelector("[data-bb-menu]");
    if (menuBtn) menuBtn.textContent = L("← Meny", "← Menu");
    const restartBtn = this.hudRoot.querySelector("[data-bb-restart]");
    if (restartBtn) restartBtn.textContent = L("↻ Börja om", "↻ Restart");
    const zHead = this.hudRoot.querySelector("[data-bb-zhead]");
    if (zHead) zHead.textContent = L("TRÄFFZONER", "TARGET ZONES");
    const mTag = this.hudRoot.querySelector("[data-bb-mode-tag]");
    if (mTag) mTag.textContent = isKidsMode() ? L("BARN", "KIDS") : L("VUXEN", "ADULT");
    const vNext = this.hudRoot.querySelector("[data-bb-vnext]");
    if (vNext) vNext.textContent = L("Nästa Boss →", "Next Boss →");
    const vReplay = this.hudRoot.querySelector("[data-bb-vreplay]");
    if (vReplay) vReplay.textContent = L("Spela igen", "Play Again");
    const vMenu = this.hudRoot.querySelector("[data-bb-vmenu]");
    if (vMenu) vMenu.textContent = L("Meny", "Menu");

    this.renderBossTabs();
    this.refreshZoneVisuals();
    this.syncBossBarUi();
    this.syncTelemetryUi();
    this.syncPlayerUi();
  }

  private syncBossBarUi(): void {
    const def = this.bossDef;
    const en = getLocale() === "en";
    if (this.bossNameEl) this.bossNameEl.textContent = `${def.icon} ${en ? def.nameEn : def.nameSv}`;
    const pct = Math.max(0, Math.min(100, (this.bossHp / Math.max(1, this.bossMaxHp)) * 100));
    if (this.hpFillEl) this.hpFillEl.style.width = `${pct.toFixed(1)}%`;
    if (this.hpTrailEl) this.hpTrailEl.style.width = `${pct.toFixed(1)}%`;
    if (this.hpNumEl) this.hpNumEl.textContent = `${Math.ceil(this.bossHp)} / ${this.bossMaxHp} HP`;

    if (this.bossBarEl) {
      this.bossBarEl.className = "bb-boss-bar" + (this.bossPhase === 2 ? " p2" : this.bossPhase === 3 ? " p3" : "");
    }
    if (this.phaseBadgeEl) {
      this.phaseBadgeEl.className = "bb-phase-badge" + (this.bossPhase === 2 ? " p2" : this.bossPhase === 3 ? " p3" : "");
      if (this.bossPhase === 1) this.phaseBadgeEl.textContent = L("FAS 1", "PHASE 1");
      else if (this.bossPhase === 2) this.phaseBadgeEl.textContent = L("FAS 2 · RASANDE", "PHASE 2 · ENRAGED");
      else this.phaseBadgeEl.textContent = L("FAS 3 · SLUTFAS", "PHASE 3 · FINAL STAND");
    }
    this.syncAiBannerUi();

    const activeZone = this.zones[this.activeZoneIndex]?.def ?? def.zones[0];
    if (this.weakPillEl && activeZone) {
      const zName = en ? activeZone.labelEn : activeZone.labelSv;
      const zHint = en ? activeZone.hintEn : activeZone.hintSv;
      this.weakPillEl.textContent = L(
        `🎯 AKTIV SVAGHET: ${zName} (${zHint}) · ×2 SKADA!`,
        `🎯 ACTIVE WEAKNESS: ${zName} (${zHint}) · ×2 DMG!`,
      );
    }
    if (this.distPillEl) {
      this.distPillEl.textContent = `${def.distanceM} m · ${en ? def.subtitleEn : def.subtitleSv}`;
    }
  }

  private syncZoneListUi(): void {
    if (!this.zoneListEl) return;
    const en = getLocale() === "en";
    this.zoneListEl.innerHTML = this.bossDef.zones
      .map((z, idx) => {
        const active = idx === this.activeZoneIndex;
        const name = en ? z.labelEn : z.labelSv;
        const hint = en ? z.hintEn : z.hintSv;
        return `<div class="bb-zone-item${active ? " active" : ""}"><span>${name}</span><span class="bb-zone-tag">${active ? "×2 " : ""}${hint}</span></div>`;
      })
      .join("");
  }

  private syncPlayerUi(): void {
    if (this.hudRoot) {
      this.hudRoot.querySelectorAll<HTMLButtonElement>("[data-bb-pcount] button").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.p) === this.playerCount);
      });
    }
    if (!this.playerChipsEl) return;
    this.playerChipsEl.innerHTML = this.players
      .map((p, i) => {
        const active = i === this.currentPlayer;
        return `<span class="bb-p-chip${active ? " active" : ""}">P${i + 1}: ${p.damage} HP</span>`;
      })
      .join("");
  }

  private syncTelemetryUi(): void {
    if (!this.telemetryEl) return;
    const s = this.lastShotStats;
    const acc = this.totalShots > 0 ? Math.round((this.totalHits / this.totalShots) * 100) : 0;
    const dmgVal = s ? (s.damage > 0 ? `-${s.damage} HP` : L("MISS", "MISS")) : "—";
    const dmgSub = s ? s.zoneName : L("Slå mot glödande ringar!", "Aim for glowing rings!");

    this.telemetryEl.innerHTML = [
      `<div class="bb-metric primary"><span class="bb-metric-label">${L("SKADA / TRÄFF", "DAMAGE / HIT")}</span><span class="bb-metric-val">${dmgVal}</span><span class="bb-metric-sub">${dmgSub}</span></div>`,
      `<div class="bb-metric"><span class="bb-metric-label">CARRY</span><span class="bb-metric-val">${s ? s.carryM.toFixed(0) + "m" : "—"}</span><span class="bb-metric-sub">${L("Mål", "Boss")} ${this.bossDef.distanceM}m</span></div>`,
      `<div class="bb-metric"><span class="bb-metric-label">${L("BOLLHAST.", "BALL SPD")}</span><span class="bb-metric-val">${s ? s.ballSpeedMph.toFixed(0) : "—"}</span><span class="bb-metric-sub">${s ? s.ballSpeedMs.toFixed(1) + " m/s · mph" : "mph"}</span></div>`,
      `<div class="bb-metric"><span class="bb-metric-label">LAUNCH</span><span class="bb-metric-val">${s ? s.launchDeg.toFixed(1) + "°" : "—"}</span><span class="bb-metric-sub">${L("Utgångsvinkel", "Launch angle")}</span></div>`,
      `<div class="bb-metric"><span class="bb-metric-label">${L("SIDLED", "OFFLINE")}</span><span class="bb-metric-val">${s ? (s.offlineM >= 0 ? "+" : "") + s.offlineM.toFixed(1) + "m" : "—"}</span><span class="bb-metric-sub">${L("Vänster / Höger", "Left / Right")}</span></div>`,
      `<div class="bb-metric"><span class="bb-metric-label">${L("MAXHÖJD", "APEX")}</span><span class="bb-metric-val">${s ? s.peakHeightM.toFixed(0) + "m" : "—"}</span><span class="bb-metric-sub">${L("Bollbana", "Peak height")}</span></div>`,
      `<div class="bb-metric"><span class="bb-metric-label">${L("TRÄFFSÄKERHET", "ACCURACY")}</span><span class="bb-metric-val">${acc}%</span><span class="bb-metric-sub">${this.totalHits}/${this.totalShots} · ${this.totalCrits} CRIT</span></div>`,
    ].join("");
  }

  private syncAiBannerUi(): void {
    if (!this.aiBannerEl) return;
    if (this.bossDefeated) {
      this.aiBannerEl.className = "bb-ai-banner";
      this.aiBannerEl.textContent = "";
      return;
    }
    const en = getLocale() === "en";
    if (this.bossAi.state === "telegraph" && this.bossAi.currentAttack) {
      this.aiBannerEl.className = "bb-ai-banner show telegraph";
      this.aiBannerEl.textContent = en ? this.bossAi.currentAttack.telegraphEn : this.bossAi.currentAttack.telegraphSv;
    } else if (this.bossAi.state === "stagger") {
      this.aiBannerEl.className = "bb-ai-banner show stagger";
      this.aiBannerEl.textContent = L("⭐ VACKLAR! EXPONERAD SVAGPUNKT — +45% SKADA!", "⭐ STAGGERED! EXPOSED WEAK SPOT — +45% DMG!");
    } else if (this.bossAi.state === "phaseTransition") {
      this.aiBannerEl.className = "bb-ai-banner show phase";
      this.aiBannerEl.textContent = this.bossPhase === 3
        ? L("🔥 FAS 3: SLUTFAS — BOSSEN GÅR ALL-IN!", "🔥 PHASE 3: FINAL STAND — BOSS UNLEASHED!")
        : L("⚡ FAS 2: RASANDE — NYA ATTACKER!", "⚡ PHASE 2: ENRAGED — NEW ATTACKS!");
    } else {
      this.aiBannerEl.className = "bb-ai-banner";
      this.aiBannerEl.textContent = "";
    }
  }

  private showCallout(text: string, style: "normal" | "crit" | "phase" | "counter" | "danger" = "normal", duration = 2.6): void {
    if (!this.calloutEl) return;
    this.calloutEl.textContent = text;
    this.calloutEl.className = "bb-callout show" + (style !== "normal" ? " " + style : "");
    this.calloutTimer = duration;
  }

  private triggerImpactFlash(): void {
    this.impactFlashTimer = 0.45;
    if (this.impactFlashEl) this.impactFlashEl.classList.add("show");
  }

  private applyPhaseAtmosphere(): void {
    const def = this.bossDef;
    if (this.bossPhase === 1) {
      if (this.arenaFog) {
        this.arenaFog.color.setHex(def.fogColor);
        this.arenaFog.density = def.id === "fire-dragon" ? 0.00155 : 0.0019;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(def.accentColor);
        this.rimLight.intensity = 1.35;
      }
      if (this.bossGlowLight) {
        this.bossGlowLight.color.setHex(def.accentColor);
        this.bossGlowLight.intensity = 11.5;
      }
    } else if (this.bossPhase === 2) {
      if (this.arenaFog) {
        this.arenaFog.color.setHex(def.fogColor).lerp(new THREE.Color(0x4a1d0b), 0.35);
        this.arenaFog.density = 0.0022;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0xf97316);
        this.rimLight.intensity = 2.0;
      }
      if (this.bossGlowLight) {
        this.bossGlowLight.color.setHex(0xf97316);
        this.bossGlowLight.intensity = 17.5;
      }
    } else {
      if (this.arenaFog) {
        this.arenaFog.color.setHex(def.fogColor).lerp(new THREE.Color(0x4f0a12), 0.52);
        this.arenaFog.density = 0.00255;
      }
      if (this.rimLight) {
        this.rimLight.color.setHex(0xef4444);
        this.rimLight.intensity = 2.75;
      }
      if (this.bossGlowLight) {
        this.bossGlowLight.color.setHex(0xef4444);
        this.bossGlowLight.intensity = 24.0;
      }
    }
  }

  private spawnBossAttackVfx(atk: BossAttackDef): void {
    const def = this.bossDef;
    const origin = this.bossRoot.position.clone().add(new THREE.Vector3(0, def.bodyCenterY * 0.72, 10));

    if (atk.kind === "lunge") {
      const slamPos = new THREE.Vector3(this.bossRoot.position.x, 1.2, this.bossRoot.position.z + 12);
      this.spawnShockwave(slamPos, atk.projectileColor, 34, 0.85);
      this.spawnShockwave(slamPos.clone().add(new THREE.Vector3(0, 1.5, 2)), 0xfacc15, 22, 0.65);
      this.spawnDebrisBurst(slamPos, atk.projectileColor, 28, 28);
      this.shake.kick(0.78);
      this.triggerImpactFlash();
      this.ctx.audio.cannonBoom();
      this.ctx.audio.explode();
    } else if (atk.kind === "sonic") {
      for (let i = 0; i < atk.projectileCount; i++) {
        const ringGeo = new THREE.RingGeometry(4.5, 6.2, 32);
        const ringMat = new THREE.MeshBasicMaterial({
          color: atk.projectileColor,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(ringGeo, ringMat);
        mesh.position.copy(origin).add(new THREE.Vector3(0, 0, i * 6));
        this.effectsGroup.add(mesh);
        this.projectiles.push({
          mesh,
          vel: new THREE.Vector3((i - 1) * 2.4, -2.2, 68 + i * 8),
          gravity: 0,
          colorHex: atk.projectileColor,
          age: 0,
          maxAge: 2.2,
          isRing: true,
        });
      }
      this.shake.kick(0.5);
      this.ctx.audio.cannonBoom();
      this.ctx.audio.ufoBeam();
    } else if (atk.kind === "beam" || atk.kind === "breath") {
      this.shake.kick(0.62);
      this.triggerImpactFlash();
      if (atk.kind === "breath") this.ctx.audio.trexRoar();
      else this.ctx.audio.ufoBeam();
      this.spawnProjectiles(origin, atk);
    } else {
      this.spawnProjectiles(origin, atk);
      this.spawnShockwave(origin, atk.projectileColor, 20, 0.6);
      this.shake.kick(0.45);
      if (def.id === "kraken-ship") this.ctx.audio.cannonBoom();
      else if (def.id === "mega-robot") this.ctx.audio.spaceLaunch();
      else this.ctx.audio.explode();
    }
  }

  private spawnProjectiles(origin: THREE.Vector3, atk: BossAttackDef): void {
    const count = atk.projectileCount;
    if (count <= 0) return;
    const flightSec = 1.25;
    for (let i = 0; i < count; i++) {
      const spread = count === 1 ? 0 : (i / (count - 1) - 0.5) * 14;
      const target = new THREE.Vector3(spread, 1.4, 2.0);
      const start = origin.clone().add(new THREE.Vector3(spread * 0.35, (i % 2) * 3.0, 0));
      const grav = 16;
      const vx = (target.x - start.x) / flightSec;
      const vz = (target.z - start.z) / flightSec;
      const vy = (target.y - start.y + 0.5 * grav * flightSec * flightSec) / flightSec;

      const geo = new THREE.DodecahedronGeometry(1.65, 1);
      const mat = new THREE.MeshStandardMaterial({
        color: atk.projectileColor,
        emissive: atk.projectileColor,
        emissiveIntensity: 1.8,
        roughness: 0.25,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(start);
      this.effectsGroup.add(mesh);
      this.projectiles.push({
        mesh,
        vel: new THREE.Vector3(vx, vy, vz),
        gravity: grav,
        colorHex: atk.projectileColor,
        age: 0,
        maxAge: flightSec + 0.45,
      });
    }
  }

  private showVictory(): void {
    if (!this.victoryEl) return;
    const def = this.bossDef;
    const en = getLocale() === "en";
    const kicker = this.victoryEl.querySelector("[data-bb-vkicker]");
    if (kicker) kicker.textContent = L("🏆 BOSS BESEGRAD!", "🏆 BOSS DEFEATED!");
    const title = this.victoryEl.querySelector("[data-bb-vtitle]");
    if (title) title.textContent = `${def.icon} ${en ? def.nameEn : def.nameSv}`;

    const acc = this.totalShots > 0 ? Math.round((this.totalHits / this.totalShots) * 100) : 0;
    const grid = this.victoryEl.querySelector("[data-bb-vgrid]");
    if (grid) {
      grid.innerHTML = [
        `<div class="bb-vstat"><div class="bb-vstat-l">${L("TOTALA SLAG", "TOTAL SHOTS")}</div><div class="bb-vstat-v">${this.totalShots}</div></div>`,
        `<div class="bb-vstat"><div class="bb-vstat-l">${L("TRÄFFSÄKERHET", "ACCURACY")}</div><div class="bb-vstat-v">${acc}%</div></div>`,
        `<div class="bb-vstat"><div class="bb-vstat-l">${L("KRITISKA", "CRITICALS")}</div><div class="bb-vstat-v">${this.totalCrits}</div></div>`,
        `<div class="bb-vstat"><div class="bb-vstat-l">${L("BÄSTA SLAG", "BEST SHOT")}</div><div class="bb-vstat-v">-${this.bestShotDmg}</div></div>`,
      ].join("");
    }

    const pWrap = this.victoryEl.querySelector("[data-bb-vplayers]");
    if (pWrap) {
      if (this.playerCount > 1) {
        const sorted = [...this.players].sort((a, b) => b.damage - a.damage);
        pWrap.innerHTML = sorted
          .map((p, idx) => `<div class="bb-v-prow"><span>#${idx + 1} ${p.name}</span><span>${p.damage} HP · ${p.crits} CRIT</span></div>`)
          .join("");
      } else {
        pWrap.innerHTML = "";
      }
    }

    this.victoryEl.classList.add("show");
  }

  private hideVictory(): void {
    this.victoryEl?.classList.remove("show");
  }

  start(): void {
    this.ctx.showStats(null);
    this.ctx.showResults(false);
    if (typeof document !== "undefined") {
      document.body.classList.add("bb-active");
    }
    this.resetBallToTee();
  }

  restart(): void {
    this.loadBoss(this.activeBossIdx);
  }

  private resetBallToTee(): void {
    this.bossSweep.bodyPoint = null;
    this.bossSweepBall = null;
    this.inFlight = false;
    this.ballState = null;
    this.flightTime = 0;
    this.resetTimer = 0;
    this.ballMesh.position.set(0, 0.14, 0);
    this.ballMesh.visible = true;
    this.magnetTargetZone = null;
  }

  onBallReady(_event: BallReadyEvent): void {
    if (!this.inFlight) this.resetBallToTee();
  }

  onImpact(_event: ShotImpactEvent): void {
    this.ctx.audio.hit(0.9);
  }

  onShot(event: ShotEvent): void {
    if (this.inFlight || this.bossDefeated) return;
    const kids = isKidsMode();
    const launch = launchFromShot(event);

    let ballSpeedMs = launch.ballSpeedMs;
    let launchAngle = launch.launchAngle;
    let direction = launch.direction + this.aimHeading;
    const backspinRpm = launch.backspinRpm;
    const sidespinRpm = launch.sidespinRpm;
    this.magnetTargetZone = null;

    // played with the mouse: at the point of the boss that was clicked, or to rest on the ground there
    const tee = { x: 0, y: 0.14, z: 0 };
    const at = event.landAt ?? null;
    const click = !at ? null : at.y > 0.05 ? planThrough(tee, at, 62) : planToRest(tee, at);
    this.roll = click?.roll ?? null;
    if (click) {
      ballSpeedMs = click.launch.ballSpeedMs;
      launchAngle = click.launch.launchAngle;
    } else if (kids) {
      // Very forgiving Kids mode (~52% off-center dampening + carry assist so young players reach the boss)
      direction *= 0.48;
      if (ballSpeedMs < 48) {
        ballSpeedMs = Math.min(56, ballSpeedMs * 1.32 + 12);
        launchAngle = Math.max(launchAngle, 0.28);
      }
      // Miss-streak pity/magnet assist: after 2 consecutive misses, smoothly curve next shot into active weak spot!
      if (this.missStreak >= 2) {
        const target = this.zones[this.activeZoneIndex] ?? this.zones[0] ?? null;
        if (target) {
          this.magnetTargetZone = target;
          const targetDir = Math.atan2(target.worldPos.x, Math.max(10, -target.worldPos.z));
          direction = direction * 0.35 + targetDir * 0.65;
          ballSpeedMs = Math.max(ballSpeedMs, 52);
          launchAngle = Math.max(launchAngle, 0.30);
        }
      }
    }

    this.ballState = click?.ball ?? createBallState(
      tee,
      ballSpeedMs,
      launchAngle,
      direction,
      backspinRpm,
      sidespinRpm,
    );
    this.prevBallPos.set(0, 0.14, 0);
    this.bossSweep.bodyPoint = null;
    this.inFlight = true;
    this.beginFlightHold(this.ballState);
    this.flightTime = 0;
    this.resetTimer = 0;
    this.shotPeakY = 0.14;
    this.shotBallSpeedMs = ballSpeedMs;
    this.shotLaunchDeg = (launchAngle * 180) / Math.PI;

    // Create glowing 3D shot tracer
    const colorHex = TRACER_PALETTE[this.totalShots % TRACER_PALETTE.length];
    const tracer = new ShotTracer3D(colorHex);
    this.tracerGroup.add(tracer.group);
    this.tracers.push(tracer);
    while (this.tracers.length > MAX_TRACERS) {
      const old = this.tracers.shift();
      if (old) {
        this.tracerGroup.remove(old.group);
        old.dispose();
      }
    }
    this.tracers.forEach((tr, idx) => {
      const ageFrac = (idx + 1) / this.tracers.length;
      tr.setOpacity(0.32 + 0.68 * ageFrac);
    });

    this.activeTracer = tracer;
    this.activeTracerPts = [new THREE.Vector3(0, 0.14, 0)];

    this.ctx.audio.hit(Math.min(1, ballSpeedMs / 68));
    this.ctx.audio.whoosh(Math.min(1, ballSpeedMs / 70));
  }

  private resolveImpact(hitType: "crit" | "zone" | "body" | "miss", impactPos: THREE.Vector3, zone?: ZoneRuntime): void {
    kidsResult(hitType === "miss" ? "miss" : hitType === "crit" ? "super" : "hit", kidsScreenOf(impactPos, this.camera), hitType === "crit" ? "SUPERTRÄFF!" : undefined);
    const kids = isKidsMode();
    const en = getLocale() === "en";
    const def = this.bossDef;

    this.bossSweep.bodyPoint = null;
    this.totalShots++;
    const player = this.players[this.currentPlayer];
    if (player) player.shots++;

    let damage = 0;
    let zoneLabel = L("Missade bossen", "Missed boss");

    if (hitType === "crit" && zone) {
      damage = kids ? 360 : 300;
      zoneLabel = `×2 ${en ? zone.def.labelEn : zone.def.labelSv}`;
      zone.flashTimer = 0.65;
      this.totalHits++;
      this.totalCrits++;
      if (player) {
        player.hits++;
        player.crits++;
      }
    } else if (hitType === "zone" && zone) {
      damage = kids ? 220 : 175;
      zoneLabel = en ? zone.def.labelEn : zone.def.labelSv;
      zone.flashTimer = 0.5;
      this.totalHits++;
      if (player) player.hits++;
    } else if (hitType === "body") {
      damage = kids ? 95 : 65;
      zoneLabel = L("Kroppsträff", "Body Hit");
      this.totalHits++;
      if (player) player.hits++;
    }

    this.magnetTargetZone = null;
    if (damage > 0) {
      this.missStreak = 0;

      // Check Counter-Hit Interrupt (hitting boss while telegraphing an attack!)
      const wasCounter = this.bossAi.state === "telegraph";
      const wasStaggerBonus = this.bossAi.state === "stagger";
      const brokeShield = this.bossAi.shieldActive;

      if (wasCounter) {
        damage = Math.round(damage * 1.5);
        this.bossAi.state = "stagger";
        this.bossAi.stateTime = 0;
        this.bossAi.stateDuration = getStaggerDuration(kids);
        this.bossAi.currentAttack = null;
        this.bossAi.attackImpactFired = false;
        if (this.beamMesh) this.beamMesh.visible = false;
      } else if (wasStaggerBonus) {
        damage = Math.round(damage * 1.45);
      }

      if (brokeShield) {
        this.bossAi.shieldActive = false;
        this.bossAi.shieldTimer = 0;
        this.spawnDebrisBurst(impactPos, 0x38bdf8, 18, 24);
        this.ctx.audio.blockHit();
        this.ctx.audio.zap();
      }

      this.bossHp = Math.max(0, this.bossHp - damage);
      this.bossFlinch = wasCounter ? 1.35 : hitType === "crit" ? 1.0 : 0.72;
      if (damage > this.bestShotDmg) this.bestShotDmg = damage;
      if (player) player.damage += damage;

      // Visual & audio impact explosion
      const burstCol = wasCounter ? 0x38bdf8 : hitType === "crit" || wasStaggerBonus ? 0xfacc15 : hitType === "zone" ? 0x38bdf8 : def.accentColor;
      this.spawnShockwave(impactPos, burstCol, wasCounter ? 28 : hitType === "crit" ? 19 : 13, wasCounter ? 0.75 : 0.55);
      this.spawnDebrisBurst(impactPos, burstCol, wasCounter ? 36 : hitType === "crit" ? 28 : 16, wasCounter ? 30 : hitType === "crit" ? 26 : 18);
      this.fx.confettiBurst(impactPos, wasCounter ? 48 : hitType === "crit" ? 36 : 18, 1.35);
      this.shake.kick(wasCounter ? 0.85 : hitType === "crit" ? 0.55 : 0.3);

      if (wasCounter) {
        this.ctx.audio.coreHit();
        this.ctx.audio.cheer();
        this.ctx.audio.sparkle();
        this.showCallout(L(`⚡ KONTRING! BOSSEN VACKLAR! -${damage} HP`, `⚡ COUNTER! BOSS STAGGERED! -${damage} HP`), "counter", 3.2);
      } else if (wasStaggerBonus) {
        this.ctx.audio.gold();
        this.ctx.audio.sparkle();
        this.showCallout(L(`⭐ STAGGER-BONUS! -${damage} HP`, `⭐ STAGGER BONUS! -${damage} HP`), "crit", 2.8);
      } else if (hitType === "crit") {
        this.ctx.audio.cheer();
        this.ctx.audio.sparkle();
        this.showCallout(L(`💥 ⭐ SUPERTRÄFF! -${damage} HP`, `💥 CRITICAL HIT! -${damage} HP`), "crit", 2.8);
      } else if (hitType === "zone") {
        this.ctx.audio.sparkle();
        this.showCallout(L(`🎯 ZONTRÄFF! -${damage} HP`, `🎯 ZONE HIT! -${damage} HP`), "normal", 2.3);
      } else {
        this.ctx.audio.blockHit();
        this.showCallout(L(`⚡ TRÄFF! -${damage} HP`, `⚡ HIT! -${damage} HP`), "normal", 2.0);
      }

      // Check boss defeat or phase escalation
      const hpFrac = this.bossHp / Math.max(1, this.bossMaxHp);
      if (this.bossHp <= 0) {
        this.triggerBossDefeat();
      } else if (hpFrac <= 0.3 && this.bossPhase < 3) {
        this.bossPhase = 3;
        this.bossRoarTimer = 1.65;
        this.bossAi.state = "phaseTransition";
        this.bossAi.stateTime = 0;
        this.bossAi.stateDuration = 1.65;
        this.bossAi.currentAttack = null;
        this.bossAi.shieldActive = true;
        this.bossAi.shieldTimer = 5.5;
        if (this.beamMesh) this.beamMesh.visible = false;
        this.applyPhaseAtmosphere();
        this.shake.kick(0.9);
        this.ctx.audio.trexRoar();
        this.ctx.audio.explode();
        const burstCenter = this.bossRoot.position.clone().add(new THREE.Vector3(0, def.bodyCenterY * 0.7, 6));
        this.spawnShockwave(burstCenter, 0xef4444, 40, 0.95);
        this.spawnDebrisBurst(burstCenter, 0xef4444, 34, 32);
        this.showCallout(L("🔥 FAS 3 — SLUTFAS!", "🔥 PHASE 3 — FINAL STAND!"), "phase", 3.2);
      } else if (hpFrac <= 0.65 && this.bossPhase < 2) {
        this.bossPhase = 2;
        this.bossRoarTimer = 1.55;
        this.bossAi.state = "phaseTransition";
        this.bossAi.stateTime = 0;
        this.bossAi.stateDuration = 1.55;
        this.bossAi.currentAttack = null;
        this.bossAi.shieldActive = true;
        this.bossAi.shieldTimer = 4.5;
        if (this.beamMesh) this.beamMesh.visible = false;
        this.applyPhaseAtmosphere();
        this.shake.kick(0.7);
        this.ctx.audio.trexRoar();
        this.ctx.audio.explode();
        const burstCenter = this.bossRoot.position.clone().add(new THREE.Vector3(0, def.bodyCenterY * 0.7, 6));
        this.spawnShockwave(burstCenter, 0xf97316, 34, 0.85);
        this.spawnDebrisBurst(burstCenter, 0xf97316, 26, 26);
        this.showCallout(L("⚡ FAS 2 — RASANDE!", "⚡ PHASE 2 — ENRAGED!"), "phase", 3.0);
      }
    } else {
      this.missStreak++;
      this.ctx.audio.bounce(0.5);
      this.showCallout(L("Sikte nästa! Sikta mot gul ×2-ring", "Close! Aim for the gold ×2 ring"), "normal", 2.0);
    }

    const carryM = Math.hypot(impactPos.x, impactPos.z);
    this.lastShotStats = {
      damage,
      hitType,
      zoneName: zoneLabel,
      carryM,
      ballSpeedMs: this.shotBallSpeedMs,
      ballSpeedMph: this.shotBallSpeedMs * 2.23694,
      launchDeg: this.shotLaunchDeg,
      offlineM: impactPos.x,
      peakHeightM: this.shotPeakY,
    };

    // Rotate active weakness zone & advance player turn
    if (!this.bossDefeated) {
      this.activeZoneIndex = (this.activeZoneIndex + 1) % this.zones.length;
      this.refreshZoneVisuals();
      this.currentPlayer = (this.currentPlayer + 1) % this.playerCount;
    }

    this.syncBossBarUi();
    this.syncTelemetryUi();
    this.syncPlayerUi();

    this.inFlight = false;
    this.ballMesh.visible = false;
    this.resetTimer = 1.35;
  }

  private triggerBossDefeat(): void {
    this.bossDefeated = true;
    this.defeatTimer = 0;
    this.defeatStageTwoFired = false;
    this.bossAi.state = "defeat";
    this.bossAi.stateTime = 0;
    this.bossAi.currentAttack = null;
    this.bossAi.shieldActive = false;
    if (this.telegraphRing) this.telegraphRing.visible = false;
    if (this.shieldMesh) this.shieldMesh.visible = false;
    if (this.beamMesh) this.beamMesh.visible = false;
    const center = this.bossRoot.position.clone().add(new THREE.Vector3(0, this.bossDef.bodyCenterY, 2));

    // Stage 1 multi-wave 3D explosion
    this.shake.kick(1.2);
    this.spawnShockwave(center, 0xfacc15, 44, 1.05);
    this.spawnShockwave(center.clone().add(new THREE.Vector3(0, 6, 4)), 0xf97316, 36, 0.9);
    this.spawnDebrisBurst(center, this.bossDef.accentColor, 48, 34);
    this.spawnDebrisBurst(center.clone().add(new THREE.Vector3(0, 8, 2)), 0xfacc15, 32, 28);
    this.fx.confettiBurst(center, 80, 2.2);
    this.fx.goldCoinFountain(center, 45);
    this.ctx.audio.explode();
    this.ctx.audio.collapse();
    this.ctx.audio.podiumFanfare();
    this.ctx.audio.cheer();

    this.showCallout(L("🏆 BOSS BESEGRAD!", "🏆 BOSS DEFEATED!"), "crit", 3.5);
    setTimeout(() => {
      if (!this.disposed && this.bossDefeated) {
        this.showVictory();
      }
    }, 1500);
  }

  /** Keep the targets the player saw at launch nearly still while the ball is in the air. */
  private beginFlightHold(ball: BallState | null): void {
    const zones = new Map<ZoneRuntime, THREE.Vector3>();
    this.bossRoot.updateMatrixWorld(true);
    const inverse = this.bossRoot.matrixWorld.clone().invert();
    for (const z of this.zones) {
      zones.set(z, z.worldPos.clone().applyMatrix4(inverse));
    }
    this.flightHold = {
      ball,
      position: this.bossRoot.position.clone(),
      quaternion: this.bossRoot.quaternion.clone(),
      zones,
      weight: 1,
      releaseTime: 0,
      released: false,
    };
  }

  private updateFlightHold(dt: number): void {
    if (this.bossDefeated) {
      this.flightHold = null;
      return;
    }
    const flying = this.inFlight && this.ballState !== null;
    if (flying && (!this.flightHold || this.flightHold.ball !== this.ballState || this.flightHold.released)) {
      this.beginFlightHold(this.ballState);
    }
    const hold = this.flightHold;
    if (!hold) return;

    if (flying) {
      hold.releaseTime += dt;
      // Retain a very small amount of the boss's movement.
      hold.weight = 1 - 0.03 * Math.min(1, hold.releaseTime / 0.5);
    } else {
      if (!hold.released) {
        // Start the return from exactly what is displayed now.
        const ball = hold.ball;
        this.beginFlightHold(ball);
        const released = this.flightHold!;
        released.released = true;
        released.releaseTime = 0;
      }
      const released = this.flightHold!;
      released.releaseTime += dt;
      const u = Math.min(1, released.releaseTime / 0.8);
      released.weight = 1 - u * u * (3 - 2 * u);
      if (u >= 1) this.flightHold = null;
    }
  }

  update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.elapsed += safeDt;
    this.atmosphere?.update(safeDt);
    const def = this.bossDef;

    // Callout fade timer
    if (this.calloutTimer > 0) {
      this.calloutTimer -= safeDt;
      if (this.calloutTimer <= 0 && this.calloutEl) {
        this.calloutEl.classList.remove("show");
      }
    }

    // Impact screen-edge flash fade
    if (this.impactFlashTimer > 0) {
      this.impactFlashTimer = Math.max(0, this.impactFlashTimer - safeDt);
      if (this.impactFlashTimer <= 0 && this.impactFlashEl) {
        this.impactFlashEl.classList.remove("show");
      }
    }

    const kids = isKidsMode();
    const en = getLocale() === "en";
    const phaseSpeed = this.bossPhase === 1 ? 1.0 : this.bossPhase === 2 ? 1.55 : 2.15;

    if (this.bossFlinch > 0) this.bossFlinch = Math.max(0, this.bossFlinch - safeDt * 2.8);
    if (this.bossRoarTimer > 0) this.bossRoarTimer = Math.max(0, this.bossRoarTimer - safeDt);

    // Step Multi-Phase Boss AI State Machine
    if (this.bossDefeated) {
      this.flightHold = null;
      this.defeatTimer += safeDt;
      if (this.defeatTimer < 0.72) {
        const shakeX = Math.sin(this.elapsed * 42) * 1.4;
        this.bossRoot.position.x = this.bossAi.patrolX + shakeX;
        this.bossRoot.rotation.z = Math.sin(this.elapsed * 26) * 0.16;
        this.bossRoot.rotation.x = 0.25;
      } else {
        if (!this.defeatStageTwoFired) {
          this.defeatStageTwoFired = true;
          const boomPos = this.bossRoot.position.clone().add(new THREE.Vector3(0, def.bodyCenterY * 0.75, 4));
          this.spawnShockwave(boomPos, 0xfacc15, 48, 1.1);
          this.spawnDebrisBurst(boomPos, 0xf97316, 42, 36);
          this.shake.kick(1.0);
          this.ctx.audio.explode();
        }
        const fallT = this.defeatTimer - 0.72;
        this.bossRoot.position.y = Math.max(-32, -fallT * 13.5);
        this.bossRoot.rotation.z = Math.min(0.85, fallT * 0.55);
        this.bossRoot.rotation.x = Math.min(0.55, 0.25 + fallT * 0.35);
      }
      if (this.defeatTimer < 1.5 && Math.random() < safeDt * 9) {
        const rx = this.bossRoot.position.x + (Math.random() - 0.5) * 24;
        const ry = Math.max(2, this.bossRoot.position.y + 6 + Math.random() * 20);
        this.spawnShockwave(new THREE.Vector3(rx, ry, this.bossRoot.position.z + 4), 0xf97316, 18, 0.55);
      }
    } else {
      const ai = this.bossAi;
      const prevState = ai.state;
      ai.stateTime += safeDt;

      if (ai.shieldActive) {
        ai.shieldTimer -= safeDt;
        if (ai.shieldTimer <= 0) ai.shieldActive = false;
      }

      if (ai.state === "intro") {
        if (!ai.introSlamFired && ai.stateTime >= ai.stateDuration * 0.62) {
          ai.introSlamFired = true;
          const slamPos = new THREE.Vector3(0, 2.5, -def.distanceM + 6);
          this.spawnShockwave(slamPos, def.accentColor, 32, 0.85);
          this.spawnDebrisBurst(slamPos, def.accentColor, 20, 22);
          this.shake.kick(0.65);
          this.ctx.audio.trexRoar();
          if (def.id === "bell-titan" || def.id === "kraken-ship") this.ctx.audio.cannonBoom();
          else if (def.id === "mega-robot") this.ctx.audio.spaceLaunch();
        }
        if (ai.stateTime >= ai.stateDuration) {
          ai.state = "prowl";
          ai.stateTime = 0;
          ai.stateDuration = getProwlDuration(this.bossPhase, kids);
          const amp = getPatrolAmplitude(this.bossPhase, kids);
          ai.patrolTargetX = (Math.random() > 0.5 ? 1 : -1) * amp * (0.65 + Math.random() * 0.35);
        }
      } else if (ai.state === "prowl") {
        const amp = getPatrolAmplitude(this.bossPhase, kids);
        const speed = (this.bossPhase === 1 ? 5.0 : this.bossPhase === 2 ? 7.8 : 10.5) * (kids ? 0.78 : 1.0);
        const diff = ai.patrolTargetX - ai.patrolX;
        if (Math.abs(diff) < 1.0) {
          ai.patrolTargetX = -Math.sign(ai.patrolTargetX || 1) * amp * (0.55 + Math.random() * 0.45);
        } else {
          ai.patrolX += Math.sign(diff) * Math.min(Math.abs(diff), speed * safeDt);
        }

        if (ai.stateTime >= ai.stateDuration) {
          const atk = pickNextBossAttack(def.id, this.bossPhase, ai.attackIndex++);
          ai.currentAttack = atk;
          ai.attackImpactFired = false;
          ai.state = "telegraph";
          ai.stateTime = 0;
          ai.stateDuration = getTelegraphDuration(this.bossPhase, kids);
          if (atk.kind === "beam" || atk.kind === "sonic") this.ctx.audio.ufoBeam();
          else if (atk.kind === "breath" || def.id === "fire-dragon") this.ctx.audio.trexRoar();
          else this.ctx.audio.zap();
        }
      } else if (ai.state === "telegraph") {
        if (ai.stateTime >= ai.stateDuration && ai.currentAttack) {
          ai.state = "attack";
          ai.stateTime = 0;
          ai.stateDuration = ai.currentAttack.attackDuration;
          ai.attackImpactFired = false;
          if (this.beamMesh && (ai.currentAttack.kind === "beam" || ai.currentAttack.kind === "breath")) {
            this.beamMesh.visible = true;
            (this.beamMesh.material as THREE.MeshBasicMaterial).color.setHex(ai.currentAttack.beamColor ?? def.accentColor);
          }
        }
      } else if (ai.state === "attack" && ai.currentAttack) {
        const frac = ai.stateTime / Math.max(0.001, ai.stateDuration);
        if (!ai.attackImpactFired && frac >= ai.currentAttack.impactAtFrac) {
          ai.attackImpactFired = true;
          this.spawnBossAttackVfx(ai.currentAttack);
          this.showCallout(en ? ai.currentAttack.impactEn : ai.currentAttack.impactSv, "danger", 2.1);
        }
        if (this.beamMesh && this.beamMesh.visible) {
          const sweepAng = Math.sin((frac - 0.5) * Math.PI) * 0.42;
          this.beamMesh.rotation.y = sweepAng;
          this.beamMesh.rotation.x = 0.2;
          (this.beamMesh.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(this.elapsed * 32) * 0.22;
        }
        if (ai.stateTime >= ai.stateDuration) {
          if (this.beamMesh) this.beamMesh.visible = false;
          ai.state = "recover";
          ai.stateTime = 0;
          ai.stateDuration = 1.05;
        }
      } else if (ai.state === "recover") {
        if (ai.stateTime >= ai.stateDuration) {
          ai.currentAttack = null;
          ai.state = "prowl";
          ai.stateTime = 0;
          ai.stateDuration = getProwlDuration(this.bossPhase, kids);
          if (this.bossPhase >= 2 && !ai.shieldActive && Math.random() < (this.bossPhase === 3 ? 0.6 : 0.38)) {
            ai.shieldActive = true;
            ai.shieldTimer = 4.2;
          }
        }
      } else if (ai.state === "stagger") {
        if (Math.random() < safeDt * 5) {
          const sparkPos = this.bossRoot.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 16, def.bodyCenterY * 0.7, 6));
          this.spawnDebrisBurst(sparkPos, 0xfacc15, 3, 12);
        }
        if (ai.stateTime >= ai.stateDuration) {
          ai.state = "prowl";
          ai.stateTime = 0;
          ai.stateDuration = getProwlDuration(this.bossPhase, kids) * 0.85;
        }
      } else if (ai.state === "phaseTransition") {
        if (Math.random() < safeDt * 6) {
          const pPos = this.bossRoot.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 18, def.bodyCenterY * 0.8, 5));
          this.spawnShockwave(pPos, this.bossPhase === 3 ? 0xef4444 : 0xf97316, 22, 0.55);
        }
        if (ai.stateTime >= ai.stateDuration) {
          ai.state = "prowl";
          ai.stateTime = 0;
          ai.stateDuration = this.bossPhase === 3 ? 1.5 : getProwlDuration(this.bossPhase, kids) * 0.7;
        }
      }

      if (ai.state !== prevState) {
        this.syncAiBannerUi();
      }

      // Compute full articulated pose for this frame
      const pose = computeBossPose(def.id, ai, this.bossPhase, this.elapsed, this.bossFlinch, this.aimHeading, kids);
      this.updateFlightHold(safeDt);
      this.bossRoot.position.set(pose.offsetX, pose.offsetY, -def.distanceM + pose.offsetZ);
      this.bossRoot.rotation.set(pose.rotX, pose.rotY, pose.rotZ);
      const hold = this.flightHold;
      if (hold) {
        this.bossRoot.position.lerp(hold.position, hold.weight);
        const live = this.bossRoot.quaternion.clone();
        this.bossRoot.quaternion.copy(live).slerp(hold.quaternion, hold.weight);
      }

      // Animate individual boss rig parts with pose
      if (this.bossAnimParts.crownSpinner) {
        this.bossAnimParts.crownSpinner.rotation.y += safeDt * 2.6 * phaseSpeed * (ai.state === "telegraph" ? 2.5 : 1.0);
      }
      if (this.bossAnimParts.leftWingOrArm && this.bossAnimParts.rightWingOrArm) {
        if (def.id === "fire-dragon") {
          this.bossAnimParts.leftWingOrArm.rotation.z = pose.leftArmZ;
          this.bossAnimParts.rightWingOrArm.rotation.z = pose.rightArmZ;
          this.bossAnimParts.leftWingOrArm.rotation.y = pose.wingSweepY;
          this.bossAnimParts.rightWingOrArm.rotation.y = -pose.wingSweepY;
        } else {
          this.bossAnimParts.leftWingOrArm.rotation.z = pose.leftArmZ;
          this.bossAnimParts.rightWingOrArm.rotation.z = pose.rightArmZ;
          this.bossAnimParts.leftWingOrArm.rotation.x = pose.leftArmX;
          this.bossAnimParts.rightWingOrArm.rotation.x = pose.rightArmX;
        }
      }
      if (this.bossAnimParts.tailSegments) {
        this.bossAnimParts.tailSegments.forEach((seg, i) => {
          seg.rotation.z = Math.sin(this.elapsed * 1.5 * phaseSpeed + i * 0.6) * (ai.state === "attack" ? 0.24 : 0.12);
          seg.rotation.x = Math.cos(this.elapsed * 1.1 * phaseSpeed + i * 0.5) * 0.08;
        });
      }
      if (this.bossAnimParts.headOrDome) {
        this.bossAnimParts.headOrDome.rotation.y = pose.headYaw;
        this.bossAnimParts.headOrDome.rotation.x = pose.headPitch;
      }
      if (this.bossAnimParts.coreMesh) {
        this.bossAnimParts.coreMesh.scale.setScalar(pose.corePulseScale);
      }
      if (this.bossAnimParts.hullGroup) {
        this.bossAnimParts.hullGroup.rotation.z = pose.hullRoll;
        this.bossAnimParts.hullGroup.rotation.x = pose.hullPitch;
      }
      if (this.bossAnimParts.tentacles) {
        this.bossAnimParts.tentacles.forEach((t, i) => {
          t.rotation.z = Math.sin(this.elapsed * 2.4 * phaseSpeed * pose.tentacleBoost + i * Math.PI) * (0.2 * Math.min(2.2, pose.tentacleBoost));
          t.rotation.x = Math.cos(this.elapsed * 1.9 * phaseSpeed + i) * 0.15 * Math.min(2.0, pose.tentacleBoost);
        });
      }
      if (this.bossAnimParts.minions) {
        this.bossAnimParts.minions.forEach((m, i) => {
          const hop = ai.state === "attack" || ai.state === "telegraph" ? 3.2 : 1.8;
          m.position.y = Math.abs(Math.sin(this.elapsed * 4.4 * phaseSpeed + i * 1.1)) * hop;
        });
      }
      if (this.bossAnimParts.bellClapper) {
        this.bossAnimParts.bellClapper.rotation.z = pose.clapperSwing;
      }
      if (this.bossAnimParts.flailGroup) {
        this.bossAnimParts.flailGroup.rotation.z = pose.flailSwing;
        this.bossAnimParts.flailGroup.rotation.x = Math.cos(this.elapsed * 1.8 * phaseSpeed) * 0.24;
      }
      if (this.bossAnimParts.joysticks) {
        this.bossAnimParts.joysticks.forEach((stick, i) => {
          const frenzy = ai.state === "telegraph" || ai.state === "attack" ? 2.0 : 1.0;
          stick.rotation.x = Math.sin(this.elapsed * 4.8 * phaseSpeed * frenzy + i * 1.7) * 0.36;
          stick.rotation.z = Math.cos(this.elapsed * 3.8 * phaseSpeed * frenzy + i) * 0.22;
        });
      }
      if (this.bossAnimParts.molePilot) {
        this.bossAnimParts.molePilot.rotation.z = Math.sin(this.elapsed * 3.8 * phaseSpeed) * 0.14;
        this.bossAnimParts.molePilot.position.y = 4.0 + Math.sin(this.elapsed * 7.2 * phaseSpeed) * 0.32;
      }
      if (this.bossAnimParts.jawPivot) {
        this.bossAnimParts.jawPivot.rotation.x = pose.jawOpen;
      }
      if (this.bossAnimParts.emissiveMats) {
        this.bossAnimParts.emissiveMats.forEach((mat, i) => {
          const base = this.baseEmissiveIntensities[i] ?? 1.0;
          mat.emissiveIntensity = base * pose.emissiveBoost;
        });
      }

      // Update 3D Telegraph Charge Ring
      if (this.telegraphRing) {
        const showTele = ai.state === "telegraph";
        this.telegraphRing.visible = showTele;
        if (showTele) {
          const frac = ai.stateTime / Math.max(0.001, ai.stateDuration);
          const pulse = 1.15 - frac * 0.35 + Math.sin(this.elapsed * 26) * 0.08;
          this.telegraphRing.scale.setScalar(pulse);
          this.telegraphRing.rotation.z += safeDt * 4.5;
          const tMat = this.telegraphRing.material as THREE.MeshBasicMaterial;
          tMat.opacity = 0.45 + Math.sin(this.elapsed * 24) * 0.35;
          tMat.color.setHex(Math.sin(this.elapsed * 20) > 0 ? 0xff3b30 : 0xfacc15);
        }
      }

      // Update 3D Energy Shield Mesh
      if (this.shieldMesh) {
        this.shieldMesh.visible = ai.shieldActive;
        if (ai.shieldActive) {
          this.shieldMesh.rotation.y += safeDt * 1.4;
          this.shieldMesh.rotation.x += safeDt * 0.6;
          const sMat = this.shieldMesh.material as THREE.MeshBasicMaterial;
          sMat.opacity = 0.16 + Math.sin(this.elapsed * 8) * 0.07;
        }
      }

      // Track dynamic boss glow light with moving boss
      if (this.bossGlowLight) {
        this.bossGlowLight.position.set(
          this.bossRoot.position.x,
          Math.max(10, this.bossRoot.position.y + 24),
          this.bossRoot.position.z + 20,
        );
      }
    }

    if (this.bossAnimParts.floatingEmbers) {
      const posAttr = this.bossAnimParts.floatingEmbers.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) + safeDt * (3.2 + (i % 5) * 0.65) * (this.bossPhase === 3 ? 1.6 : 1.0);
        if (y > 55) y = 1.0;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }

    // Update weak-spot target zones synced in real-time to bossRoot's world transform!
    this.bossRoot.updateMatrixWorld(true);
    const isStaggered = this.bossAi.state === "stagger";
    const isTelegraphing = this.bossAi.state === "telegraph";
    for (const z of this.zones) {
      z.group.visible = !this.bossDefeated;
      if (this.bossDefeated) continue;
      this.tmpZoneLocal.copy(z.baseLocal);
      if (this.bossPhase === 3 && z.isActiveWeakness && !isStaggered) {
        this.tmpZoneLocal.x += Math.sin(this.elapsed * 2.4) * (kids ? 2.2 : 3.6);
        this.tmpZoneLocal.y += Math.cos(this.elapsed * 1.9) * (kids ? 1.1 : 1.8);
      }
      this.tmpZoneLocal.z += 3.6;
      const heldZone = this.flightHold?.zones.get(z);
      if (heldZone && this.flightHold) this.tmpZoneLocal.lerp(heldZone, this.flightHold.weight);
      this.tmpZoneLocal.applyMatrix4(this.bossRoot.matrixWorld);
      z.previousWorldPos.copy(z.worldPos);
      z.worldPos.copy(this.tmpZoneLocal);
      z.group.position.copy(z.worldPos);
      z.outerRing.rotation.z += safeDt * (z.isActiveWeakness ? 2.1 : 0.8) * phaseSpeed * (isTelegraphing ? 1.8 : 1.0);

      const staggerBoost = isStaggered && z.isActiveWeakness ? 1.32 : 1.0;
      const pulse = z.isActiveWeakness ? 1.0 + Math.sin(this.elapsed * 6.5) * 0.1 : 1.0 + Math.sin(this.elapsed * 3.2) * 0.04;
      const hitBoost = z.flashTimer > 0 ? 1.32 : 1.0;
      if (z.flashTimer > 0) z.flashTimer = Math.max(0, z.flashTimer - safeDt);
      z.outerRing.scale.setScalar(pulse * hitBoost * staggerBoost);
      z.innerRing.scale.setScalar(pulse * hitBoost * staggerBoost);
    }

    // Step golf ball flight & check 3D zone / boss collisions
    if (this.inFlight && this.ballState) {
      this.flightTime += safeDt;
      this.prevBallPos.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);

      const res = stepBall(this.ballState, safeDt, 0.03);
      this.roll?.follow(this.ballState, res, safeDt);
      if (kids && this.magnetTargetZone && this.ballState) {
        const tz = this.magnetTargetZone.worldPos;
        const toX = tz.x - this.ballState.pos.x;
        const toY = tz.y - this.ballState.pos.y;
        const toZ = tz.z - this.ballState.pos.z;
        const dist = Math.hypot(toX, toY, toZ);
        if (dist > 0.5) {
          const spd = Math.max(40, Math.hypot(this.ballState.vel.x, this.ballState.vel.y, this.ballState.vel.z));
          const blend = Math.min(1, safeDt * (dist < 45 ? 7.8 : 3.6));
          this.ballState.vel.x += ((toX / dist) * spd - this.ballState.vel.x) * blend;
          this.ballState.vel.y += ((toY / dist) * spd - this.ballState.vel.y) * blend;
          this.ballState.vel.z += ((toZ / dist) * spd - this.ballState.vel.z) * blend;
          this.ballState.airborne = true;
        }
      }
      const currPos = new THREE.Vector3(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.ballMesh.position.copy(currPos);
      if (currPos.y > this.shotPeakY) this.shotPeakY = currPos.y;

      if (this.activeTracer) {
        this.activeTracerPts.push(currPos.clone());
        this.activeTracer.updatePoints(this.activeTracerPts, 0.095, 0.28);
      }

      // Give priority to displayed target zones along the swept flight between frames.
      let hitResolved = false;
      const bodyX = this.bossRoot.position.x;
      const bodyZ = this.bossRoot.position.z;
      const bodyR = kids ? def.bodyRadius * 1.58 + 3.8 : def.bodyRadius + 1.4;
      const maxY = Math.max(0, this.bossRoot.position.y) + def.bodyMaxY + 4;
      if (this.bossSweepBall !== this.ballState) {
        this.bossSweepBall = this.ballState;
        this.bossSweep.bodyPoint = null;
      }
      const hitZones = this.zones
        .filter((z) => z.group.visible)
        .map((z) => ({
          zone: z,
          center: z.worldPos,
          previousCenter: z.previousWorldPos,
          visibleRadius: (z.outerRing.geometry as THREE.RingGeometry).parameters.outerRadius * z.outerRing.scale.x,
          active: z.isActiveWeakness,
        }));
      const ended =
        res.stopped ||
        this.flightTime > 8.5 ||
        (this.bossSweep.bodyPoint !== null && (res.bounced || (currPos.z > this.prevBallPos.z && !this.magnetTargetZone)));
      const hit = resolveBossSweep(
        this.prevBallPos,
        currPos,
        hitZones,
        { x: bodyX, z: bodyZ, radius: bodyR, maxY },
        getProfileForgiveness().hitRadiusScale,
        this.bossSweep,
        ended,
      );
      if (hit) {
        const point = new THREE.Vector3(hit.point.x, hit.point.y, hit.point.z);
        if (hit.kind === "zone") {
          this.resolveImpact(hit.zone.isActiveWeakness ? "crit" : "zone", point, hit.zone);
        } else {
          this.resolveImpact("body", point);
        }
        hitResolved = true;
      }

      // Miss condition: flew past boss or stopped on ground
      if (!hitResolved && (currPos.z < this.bossRoot.position.z - 28 || res.stopped || this.flightTime > 8.5)) {
        this.resolveImpact("miss", currPos);
      }
    } else if (this.resetTimer > 0) {
      this.resetTimer -= safeDt;
      if (this.resetTimer <= 0 && !this.bossDefeated) {
        this.resetBallToTee();
      }
    }

    // Step boss projectiles flying toward the tee
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += safeDt;
      p.vel.y -= p.gravity * safeDt;
      p.mesh.position.addScaledVector(p.vel, safeDt);
      if (p.isRing) {
        p.mesh.scale.setScalar(1 + p.age * 1.8);
      } else {
        p.mesh.rotation.x += safeDt * 6.5;
        p.mesh.rotation.y += safeDt * 5.0;
      }
      const reachedTee = p.mesh.position.z >= -1.5 || p.mesh.position.y <= 0.4;
      if (reachedTee || p.age >= p.maxAge) {
        if (reachedTee) {
          this.spawnShockwave(new THREE.Vector3(p.mesh.position.x, 1.2, -3.5), p.colorHex, 14, 0.5);
          this.shake.kick(0.42);
          this.triggerImpactFlash();
          this.ctx.audio.explode();
        }
        this.effectsGroup.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }

    // Update shockwaves & flying debris
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += safeDt;
      const t = sw.age / sw.maxAge;
      if (t >= 1) {
        this.effectsGroup.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      } else {
        sw.mesh.scale.setScalar(1 + t * sw.maxScale);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
      }
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += safeDt;
      if (d.age >= d.maxAge) {
        this.effectsGroup.remove(d.mesh);
        d.mesh.geometry.dispose();
        (d.mesh.material as THREE.Material).dispose();
        this.debris.splice(i, 1);
      } else {
        d.vel.y -= 24 * safeDt;
        d.mesh.position.addScaledVector(d.vel, safeDt);
        d.mesh.rotation.x += d.rotVel.x * safeDt;
        d.mesh.rotation.y += d.rotVel.y * safeDt;
        d.mesh.rotation.z += d.rotVel.z * safeDt;
        const fade = 1 - d.age / d.maxAge;
        d.mesh.scale.setScalar(Math.max(0.05, fade));
      }
    }

    // Update particles & camera shake
    this.fx.update(safeDt);
    this.shake.update(safeDt);
    const shakeOff = this.shake.offset;
    this.camera.position.set(shakeOff.x, 2.8 + shakeOff.y, 10.4 + shakeOff.z);
    this.frameBoss(safeDt);
  }

  private frameBoss(dt: number): void {
    this.zonesGroup.updateMatrixWorld(true);
    this.framing.update(
      this.camera,
      this.bossRoot,
      this.zones,
      [this.telegraphRing, this.shieldMesh, this.beamMesh],
      this.hudRoot,
      dt,
      this.bossDefeated,
    );
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    if (isKidsMode()) {
      // kids: no body-part labels, only the active weak point is shown, ring on the boss's chest (core)
      for (const z of this.zones) {
        z.badgeSprite.visible = false;
        if (!z.isActiveWeakness) z.group.visible = false;
      }
      if (this.arenaFog) this.arenaFog.density = Math.min(this.arenaFog.density, 0.0006);
      const core = this.zones.find((z) => z.def.key === "core") ?? this.zones[0];
      if (core) kidsTarget(core.group.getWorldPosition(new THREE.Vector3()), this.camera, undefined, renderer.domElement);
      else kidsTarget(this.bossRoot.position.clone().setY(this.bossRoot.position.y + 19), this.camera, undefined, renderer.domElement);
    } else {
      kidsTarget(this.bossRoot.position.clone().setY(this.bossRoot.position.y + 6.5), this.camera, undefined, renderer.domElement);
    }
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.framing.reset();
    this.frameBoss(0);
  }

  /** The point of the boss under the mouse; beside it, the ground (the sky: the air above the boss's feet). */
  private spotUnder(event: PointerEvent): ClickSpot {
    const ray = pointerRay(event, this.camera);
    const hit = firstSeen(ray, [this.bossRoot]);
    if (hit && hit.point.y > 0.5) return { x: hit.point.x, y: hit.point.y, z: hit.point.z };
    const { origin, direction } = ray.ray;
    const t = (this.bossRoot.position.z - origin.z) / Math.min(-1e-5, direction.z);
    const y = origin.y + direction.y * t;
    if (y > 0.5) return { x: origin.x + direction.x * t, y, z: this.bossRoot.position.z };
    return groundUnderPointer(event, this.camera, { x: 0, z: 0 }, { ground: 0.03, reach: 200, scene: this.scene });
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (this.inFlight || this.bossDefeated) return true;
    const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1 - ballOffsetNdcX();
    this.aimHeading = Math.max(-0.45, Math.min(0.45, nx * 0.38));
    if (event.shiftKey) {
      this.onShot({
        speed: 0.78,
        direction: 0,
        loft: 0.34,
        source: "test",
        at: performance.now(),
        ballSpeedMs: 52,
        launchAngle: 0.26,
        landAt: this.spotUnder(event),
      });
    } else {
      this.ctx.audio.ui();
    }
    return true;
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: !this.inFlight && !this.bossDefeated, shot: !this.inFlight && !this.bossDefeated };
  }

  /**
   * ← MENY: leave Boss Battle the same way the other Robotar & Zombies games do —
   * via the shared overlay back button (Game.goBack), which returns to the menu the
   * game was launched from (Robotar & Zombies) instead of resetting to the main menu.
   */
  private returnToMenu(): void {
    const back = document.querySelector<HTMLElement>("#ui [data-game-back]");
    if (back) {
      back.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true, cancelable: true }));
      return;
    }
    this.ctx.enterWorld();
  }

  dispose(): void {
    this.disposed = true;
    this.atmosphere?.dispose();
    this.atmosphere = null;
    if (typeof document !== "undefined") {
      document.body.classList.remove("bb-active");
    }
    this.unsubLocale?.();
    this.unsubProfile?.();
    if (this.keyHandler && typeof window !== "undefined") {
      window.removeEventListener("keydown", this.keyHandler);
    }
    this.hudRoot?.remove();
    this.clearTracers();
    this.clearEffects();
    this.clearGroup(this.envGroup);
    this.clearGroup(this.bossRoot);
    this.clearGroup(this.zonesGroup);
    this.fx.dispose();
    disposeObject3D(this.ballMesh);
    this.aaa.dispose();
  }

  // Unreal HQ Integration (HqSource)
  hqKey(): string | null {
    // Boss Battle keeps its original Three.js scene (the five bosses, each with its own arena) inside the Unreal HQ window: returning null means HQ does not draw over it. The Unreal
    // HqMiniGames version replaced it with a different scene Johan did not want.
    return null;
  }

  hqHole(): ArrayBuffer {
    return buildMiniGameHqHole("boss-battle", this.hqKey()!, { tee: [0, 0, 0], pin: [0, 14, -94] });
  }

  hqFrame(): HqFrame {
    const bp = this.ballMesh.position;
    const cp = this.camera.position;
    const br = this.bossRoot.position;
    const brot = this.bossRoot.rotation;
    const bs = this.bossRoot.scale;
    const bossZ = br.z || -94;
    const state = this.bossDefeated ? "defeated" : `phase${this.bossPhase}`;
    const mgProps: HqMgProp[] = [
      { id: "boss", x: br.x, y: br.y, z: bossZ, rx: brot.x, ry: brot.y, rz: brot.z, sx: bs.x, sy: bs.y, sz: bs.z, visible: !this.bossDefeated, state },
      { id: "weak_0", x: br.x, y: br.y + 15.6, z: bossZ + 4.4, visible: !this.bossDefeated, state },
      { id: "weak_1", x: br.x - 8.2, y: br.y + 20.6, z: bossZ + 2.8, visible: !this.bossDefeated, state },
      { id: "weak_2", x: br.x + 8.2, y: br.y + 20.6, z: bossZ + 2.8, visible: !this.bossDefeated, state },
    ];
    return {
      t: performance.now() * 0.001,
      ball: [bp.x, bp.y, bp.z],
      ballR: 0.045,
      flying: this.inFlight,
      cam: [cp.x, cp.y, cp.z],
      look: [br.x, 21.8, bossZ],
      fov: this.camera.fov,
      wind: [0, 0],
      title: "Boss Battle",
      info: "",
      toPin: Math.abs(bossZ),
      shot: "",
      callout: "",
      over: false,
      course: "boss-battle",
      mgProps,
    };
  }
}
