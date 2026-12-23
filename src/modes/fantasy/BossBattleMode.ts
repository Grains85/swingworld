import * as THREE from "three";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { isKidsMode, onPlayerProfileChange } from "../../core/playerProfile";
import { getLocale, L, onLocaleChange } from "../../i18n/index";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import { createGolfBall, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { getGolfLaunchOptions } from "./course/golfLaunchOptions";
import { ShotTracer3D, TRACER_PALETTE } from "./course/shotTracer";
import { FantasyFxSystem } from "./fantasyFx";

export type BossId = "mega-robot" | "fire-dragon" | "zombot" | "kraken-ship";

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
  bodyRadius: number;
  zones: WeakZoneDef[];
};

export const BOSS_DEFS: BossDef[] = [
  {
    id: "mega-robot",
    icon: "🤖",
    shortSv: "Robot",
    shortEn: "Robot",
    nameSv: "Mega-Roboten MK-IX",
    nameEn: "Mega-Robot MK-IX",
    subtitleSv: "Vulkanisk Reaktorarena",
    subtitleEn: "Volcanic Reactor Arena",
    distanceM: 110,
    hpKids: 1000,
    hpAdult: 1600,
    accentHex: "#38bdf8",
    accentColor: 0x38bdf8,
    skyTop: 0x0b1528,
    skyHorizon: 0x6b2d1a,
    fogColor: 0x26181c,
    groundColor: 0x272a33,
    bodyCenterY: 16,
    bodyRadius: 11.5,
    zones: [
      { key: "crown", labelSv: "Antennkrona", labelEn: "Antenna Crown", hintSv: "HÖG LOBB", hintEn: "HIGH LOB", localOffset: [0, 26.5, 1.5], radiusKids: 5.5, radiusAdult: 3.6 },
      { key: "left", labelSv: "Vänster Sköldkanon", labelEn: "Left Shield Cannon", hintSv: "VÄNSTER", hintEn: "LEFT AIM", localOffset: [-14.2, 16.5, 2.2], radiusKids: 5.3, radiusAdult: 3.5 },
      { key: "right", labelSv: "Höger Sköldkanon", labelEn: "Right Shield Cannon", hintSv: "HÖGER", hintEn: "RIGHT AIM", localOffset: [14.2, 16.5, 2.2], radiusKids: 5.3, radiusAdult: 3.5 },
      { key: "core", labelSv: "Plasmakärna", labelEn: "Plasma Core", hintSv: "LÅG STINGER", hintEn: "LOW STINGER", localOffset: [0, 9.8, 4.2], radiusKids: 6.2, radiusAdult: 4.2 },
    ],
  },
  {
    id: "fire-dragon",
    icon: "🐉",
    shortSv: "Drake",
    shortEn: "Dragon",
    nameSv: "Elddraken Ignis",
    nameEn: "Fire Dragon Ignis",
    subtitleSv: "Skymningens Drakborg",
    subtitleEn: "Twilight Dragon Canyon",
    distanceM: 125,
    hpKids: 1100,
    hpAdult: 1800,
    accentHex: "#f97316",
    accentColor: 0xf97316,
    skyTop: 0x160921,
    skyHorizon: 0x8c2818,
    fogColor: 0x2d131a,
    groundColor: 0x291e1c,
    bodyCenterY: 16.5,
    bodyRadius: 12.0,
    zones: [
      { key: "crown", labelSv: "Drakhorn & Huvud", labelEn: "Dragon Crown", hintSv: "HÖG LOBB", hintEn: "HIGH LOB", localOffset: [0, 27.0, 3.5], radiusKids: 5.7, radiusAdult: 3.8 },
      { key: "left", labelSv: "Vänster Vingfäste", labelEn: "Left Wing Joint", hintSv: "VÄNSTER", hintEn: "LEFT AIM", localOffset: [-15.8, 17.5, 1.5], radiusKids: 5.5, radiusAdult: 3.7 },
      { key: "right", labelSv: "Höger Vingfäste", labelEn: "Right Wing Joint", hintSv: "HÖGER", hintEn: "RIGHT AIM", localOffset: [15.8, 17.5, 1.5], radiusKids: 5.5, radiusAdult: 3.7 },
      { key: "core", labelSv: "Magmahjärta", labelEn: "Magma Heart", hintSv: "RAK KRAFT", hintEn: "POWER CORE", localOffset: [0, 11.8, 4.6], radiusKids: 5.6, radiusAdult: 3.7 },
    ],
  },
  {
    id: "zombot",
    icon: "🧠",
    shortSv: "Zombot",
    shortEn: "Zombot",
    nameSv: "Dr. Zomboss Zombot",
    nameEn: "Dr. Zomboss Zombot",
    subtitleSv: "Månbelyst Trädgårdsborg",
    subtitleEn: "Moonlit Backyard Fortress",
    distanceM: 100,
    hpKids: 950,
    hpAdult: 1500,
    accentHex: "#84cc16",
    accentColor: 0x84cc16,
    skyTop: 0x071024,
    skyHorizon: 0x1e3a4c,
    fogColor: 0x132631,
    groundColor: 0x1d4724,
    bodyCenterY: 14.5,
    bodyRadius: 11.0,
    zones: [
      { key: "crown", labelSv: "Hjärnkupol", labelEn: "Brain Dome", hintSv: "HÖG LOBB", hintEn: "HIGH LOB", localOffset: [0, 24.5, 1.2], radiusKids: 5.4, radiusAdult: 3.5 },
      { key: "left", labelSv: "Vänster Järnnäve", labelEn: "Left Iron Fist", hintSv: "VÄNSTER", hintEn: "LEFT AIM", localOffset: [-13.2, 14.5, 3.0], radiusKids: 5.2, radiusAdult: 3.4 },
      { key: "right", labelSv: "Höger Järnnäve", labelEn: "Right Iron Fist", hintSv: "HÖGER", hintEn: "RIGHT AIM", localOffset: [13.2, 14.5, 3.0], radiusKids: 5.2, radiusAdult: 3.4 },
      { key: "core", labelSv: "Slime-Kärna", labelEn: "Slime Core", hintSv: "LÅG STINGER", hintEn: "LOW STINGER", localOffset: [0, 10.2, 4.0], radiusKids: 5.3, radiusAdult: 3.5 },
    ],
  },
  {
    id: "kraken-ship",
    icon: "🏴‍☠️",
    shortSv: "Kraken",
    shortEn: "Kraken",
    nameSv: "Kraken-Skeppet",
    nameEn: "The Kraken Galleon",
    subtitleSv: "Stormig Piratvik",
    subtitleEn: "Stormy Pirate Cove",
    distanceM: 115,
    hpKids: 1050,
    hpAdult: 1700,
    accentHex: "#a855f7",
    accentColor: 0xa855f7,
    skyTop: 0x071226,
    skyHorizon: 0x1c4768,
    fogColor: 0x112b40,
    groundColor: 0x0e2a42,
    bodyCenterY: 15.0,
    bodyRadius: 12.0,
    zones: [
      { key: "crown", labelSv: "Utkikskorg & Mast", labelEn: "Crow's Nest", hintSv: "HÖG LOBB", hintEn: "HIGH LOB", localOffset: [0, 26.8, 1.0], radiusKids: 5.6, radiusAdult: 3.6 },
      { key: "left", labelSv: "Vänster Tentakel", labelEn: "Left Tentacle", hintSv: "VÄNSTER", hintEn: "LEFT AIM", localOffset: [-15.2, 14.5, 3.5], radiusKids: 5.4, radiusAdult: 3.5 },
      { key: "right", labelSv: "Höger Tentakel", labelEn: "Right Tentacle", hintSv: "HÖGER", hintEn: "RIGHT AIM", localOffset: [15.2, 14.5, 3.5], radiusKids: 5.4, radiusAdult: 3.5 },
      { key: "core", labelSv: "Dödskalle-Kärna", labelEn: "Skull Core", hintSv: "RAK TRÄFF", hintEn: "DIRECT HIT", localOffset: [0, 10.5, 5.2], radiusKids: 5.5, radiusAdult: 3.6 },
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
  ".bb-top-left{position:fixed;top:14px;left:16px;display:flex;flex-direction:column;gap:8px;pointer-events:auto;max-width:410px;}",
  ".bb-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}",
  ".bb-btn{appearance:none;border:1px solid rgba(255,255,255,0.16);background:rgba(8,14,26,0.86);color:#f1f5f9;font-weight:800;font-size:12px;padding:7px 12px;border-radius:10px;cursor:pointer;backdrop-filter:blur(12px);transition:transform 0.12s,background 0.15s,border-color 0.15s;box-shadow:0 6px 18px rgba(0,0,0,0.42);}",
  ".bb-btn:hover{background:rgba(255,255,255,0.16);transform:translateY(-1px);}",
  ".bb-boss-tabs{display:flex;gap:5px;padding:4px;border-radius:12px;background:rgba(8,14,26,0.84);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(14px);box-shadow:0 8px 24px rgba(0,0,0,0.45);}",
  ".bb-boss-tab{appearance:none;border:1px solid transparent;background:transparent;color:#cbd5e1;font-weight:800;font-size:12px;padding:5px 9px;border-radius:8px;cursor:pointer;transition:all 0.14s;white-space:nowrap;}",
  ".bb-boss-tab:hover{background:rgba(255,255,255,0.1);color:#fff;}",
  ".bb-boss-tab.active{background:linear-gradient(135deg,#f97316,#ef4444);color:#fff;border-color:rgba(254,215,170,0.55);box-shadow:0 0 14px rgba(249,115,22,0.5);}",
  ".bb-player-bar{display:flex;gap:5px;align-items:center;}",
  ".bb-pcount-seg{display:flex;gap:2px;padding:3px;border-radius:10px;background:rgba(8,14,26,0.82);border:1px solid rgba(255,255,255,0.12);}",
  ".bb-pcount-btn{appearance:none;border:none;background:transparent;color:#94a3b8;font-weight:800;font-size:11px;padding:4px 7px;border-radius:7px;cursor:pointer;}",
  ".bb-pcount-btn.active{background:#38bdf8;color:#05101d;}",
  ".bb-p-chip{padding:4px 9px;border-radius:9px;background:rgba(8,14,26,0.8);border:1px solid rgba(255,255,255,0.12);font-size:11px;font-weight:800;color:#cbd5e1;font-variant-numeric:tabular-nums;}",
  ".bb-p-chip.active{border-color:#facc15;color:#fef08a;background:rgba(250,204,21,0.16);box-shadow:0 0 12px rgba(250,204,21,0.28);}",
  ".bb-boss-bar{position:fixed;top:14px;left:50%;transform:translateX(-50%);width:min(680px,48vw);padding:10px 16px 11px;border-radius:18px;background:rgba(8,13,24,0.88);border:1.5px solid rgba(249,115,22,0.45);backdrop-filter:blur(16px);box-shadow:0 16px 42px rgba(0,0,0,0.58);pointer-events:auto;}",
  ".bb-boss-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:7px;}",
  ".bb-boss-title-wrap{display:flex;align-items:center;gap:8px;min-width:0;}",
  ".bb-boss-name{font-size:18px;font-weight:900;letter-spacing:0.03em;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".bb-phase-badge{font-size:11px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;padding:3px 9px;border-radius:999px;background:rgba(56,189,248,0.2);border:1px solid rgba(56,189,248,0.5);color:#7dd3fc;white-space:nowrap;}",
  ".bb-phase-badge.p2{background:rgba(249,115,22,0.24);border-color:rgba(251,146,60,0.65);color:#fdba74;}",
  ".bb-phase-badge.p3{background:rgba(239,68,68,0.28);border-color:rgba(248,113,113,0.75);color:#fecaca;animation:bbPulse 1s infinite;}",
  ".bb-hp-num{font-size:14px;font-weight:900;color:#fde68a;font-variant-numeric:tabular-nums;white-space:nowrap;}",
  ".bb-hp-track{position:relative;height:16px;border-radius:999px;background:rgba(255,255,255,0.09);border:1px solid rgba(255,255,255,0.14);overflow:hidden;}",
  ".bb-hp-trail{position:absolute;inset:0 auto 0 0;background:rgba(254,240,138,0.78);border-radius:999px;transition:width 0.65s ease;}",
  ".bb-hp-fill{position:absolute;inset:0 auto 0 0;background:linear-gradient(90deg,#dc2626 0%,#f97316 55%,#facc15 100%);border-radius:999px;transition:width 0.24s ease;box-shadow:0 0 14px rgba(249,115,22,0.55);}",
  ".bb-weak-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;font-size:12px;font-weight:800;}",
  ".bb-weak-pill{display:inline-flex;align-items:center;gap:6px;color:#fde047;letter-spacing:0.02em;white-space:nowrap;}",
  ".bb-dist-pill{color:#94a3b8;font-variant-numeric:tabular-nums;white-space:nowrap;}",
  ".bb-top-right{position:fixed;top:14px;right:16px;display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:auto;}",
  ".bb-zone-card{width:248px;padding:10px 12px;border-radius:16px;background:rgba(8,13,24,0.84);border:1.5px solid rgba(56,189,248,0.28);backdrop-filter:blur(14px);box-shadow:0 12px 32px rgba(0,0,0,0.48);}",
  ".bb-zone-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:11px;font-weight:900;letter-spacing:0.09em;text-transform:uppercase;color:#94a3b8;}",
  ".bb-zone-list{display:flex;flex-direction:column;gap:4px;}",
  ".bb-zone-item{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border-radius:9px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.06);font-size:12px;font-weight:700;color:#cbd5e1;}",
  ".bb-zone-item.active{background:rgba(250,204,21,0.16);border-color:rgba(250,204,21,0.65);color:#fef08a;box-shadow:0 0 12px rgba(250,204,21,0.22);}",
  ".bb-zone-tag{font-size:10px;font-weight:900;padding:2px 6px;border-radius:6px;background:rgba(56,189,248,0.18);color:#7dd3fc;}",
  ".bb-zone-item.active .bb-zone-tag{background:#facc15;color:#0a0f1a;}",
  ".bb-callout{position:fixed;top:138px;left:50%;transform:translateX(-50%) scale(0.9);padding:11px 26px;border-radius:999px;background:rgba(8,14,26,0.92);border:2px solid #facc15;color:#fff;font-weight:900;font-size:22px;letter-spacing:0.03em;box-shadow:0 16px 40px rgba(0,0,0,0.6);opacity:0;transition:opacity 0.2s,transform 0.22s;pointer-events:none;white-space:nowrap;}",
  ".bb-callout.show{opacity:1;transform:translateX(-50%) scale(1);}",
  ".bb-callout.crit{border-color:#facc15;color:#fef08a;box-shadow:0 0 32px rgba(250,204,21,0.5);}",
  ".bb-callout.phase{border-color:#f97316;color:#fed7aa;box-shadow:0 0 34px rgba(249,115,22,0.55);}",
  ".bb-telemetry{position:fixed;left:50%;transform:translateX(-50%);bottom:14px;width:min(1120px,calc(100vw - 36px));display:grid;grid-template-columns:1.35fr repeat(6,1fr);gap:8px;padding:10px 14px;border-radius:18px;background:rgba(7,12,24,0.88);border:1.5px solid rgba(249,115,22,0.34);backdrop-filter:blur(16px);box-shadow:0 16px 40px rgba(0,0,0,0.58);pointer-events:auto;align-items:center;}",
  ".bb-metric{display:flex;flex-direction:column;gap:2px;padding:5px 9px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.07);}",
  ".bb-metric.primary{background:rgba(249,115,22,0.16);border-color:rgba(251,146,60,0.45);}",
  ".bb-metric-label{font-size:10px;font-weight:800;letter-spacing:0.09em;text-transform:uppercase;color:#94a3b8;}",
  ".bb-metric-val{font-size:22px;font-weight:900;line-height:1.05;color:#f8fafc;font-variant-numeric:tabular-nums;}",
  ".bb-metric.primary .bb-metric-val{color:#fde047;}",
  ".bb-metric-sub{font-size:11px;font-weight:700;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".bb-victory{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(4,8,18,0.72);backdrop-filter:blur(8px);z-index:25;pointer-events:auto;opacity:0;visibility:hidden;transition:opacity 0.3s ease;}",
  ".bb-victory.show{opacity:1;visibility:visible;}",
  ".bb-victory-card{width:min(560px,92vw);padding:26px 28px;border-radius:24px;background:linear-gradient(160deg,rgba(15,23,42,0.96),rgba(10,16,32,0.96));border:2px solid rgba(250,204,21,0.55);box-shadow:0 28px 80px rgba(0,0,0,0.72);text-align:center;}",
  ".bb-victory-kicker{font-size:12px;font-weight:900;letter-spacing:0.16em;text-transform:uppercase;color:#facc15;margin-bottom:4px;}",
  ".bb-victory-title{font-size:32px;font-weight:900;color:#fff;margin:0 0 16px;}",
  ".bb-victory-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px;}",
  ".bb-vstat{padding:10px 8px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);}",
  ".bb-vstat-l{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#94a3b8;}",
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

function createSkyDomeTexture(topHex: number, horizonHex: number): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  const top = new THREE.Color(topHex);
  const hor = new THREE.Color(horizonHex);
  const mid = top.clone().lerp(hor, 0.55);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, "#" + top.getHexString());
  grad.addColorStop(0.5, "#" + mid.getHexString());
  grad.addColorStop(0.84, "#" + hor.getHexString());
  grad.addColorStop(1.0, "#" + hor.clone().multiplyScalar(0.55).getHexString());
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle glowing atmospheric stars/embers in upper sky
  for (let i = 0; i < 65; i++) {
    const x = (Math.sin(i * 127.1) * 0.5 + 0.5) * 512;
    const y = (Math.cos(i * 311.7) * 0.5 + 0.5) * 115;
    const r = 0.7 + (i % 3) * 0.5;
    ctx.fillStyle = i % 5 === 0 ? "rgba(255,230,170,0.6)" : "rgba(220,240,255,0.45)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

function segmentToPointDistSq(a: THREE.Vector3, b: THREE.Vector3, p: THREE.Vector3): { distSq: number; closest: THREE.Vector3 } {
  const ab = b.clone().sub(a);
  const lenSq = ab.lengthSq();
  if (lenSq < 1e-8) return { distSq: a.distanceToSquared(p), closest: a.clone() };
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / lenSq));
  const closest = a.clone().addScaledVector(ab, t);
  return { distSq: closest.distanceToSquared(p), closest };
}

export class BossBattleMode implements GameMode {
  readonly id = "boss-battle" as const;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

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
  private readonly prevBallPos = new THREE.Vector3();
  private inFlight = false;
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

  // Animated boss sub-parts references
  private bossAnimParts: {
    leftWingOrArm?: THREE.Object3D;
    rightWingOrArm?: THREE.Object3D;
    headOrDome?: THREE.Object3D;
    coreMesh?: THREE.Mesh;
    crownSpinner?: THREE.Object3D;
    tentacles?: THREE.Object3D[];
    minions?: THREE.Object3D[];
    hullGroup?: THREE.Object3D;
    emissiveMats?: THREE.MeshStandardMaterial[];
  } = {};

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
  private bossNameEl: HTMLSpanElement | null = null;
  private phaseBadgeEl: HTMLSpanElement | null = null;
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
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.2, 650);
    this.camera.position.set(0, 3.1, 7.2);
    this.camera.lookAt(0, 14.5, -110);

    this.aaa = createAaaSceneHandle(this.scene, "stadium-twilight");
    this.fx = new FantasyFxSystem(this.scene);

    this.scene.add(this.envGroup);
    this.scene.add(this.bossRoot);
    this.scene.add(this.zonesGroup);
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
    this.bossFlinch = 0;
    this.bossRoarTimer = 0;
    this.activeZoneIndex = 0;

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

    this.camera.position.set(0, 3.1, 7.2);
    this.camera.lookAt(0, 14.5, -def.distanceM);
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
  }

  private rebuildArenaAndBoss(def: BossDef): void {
    this.clearGroup(this.envGroup);
    this.clearGroup(this.bossRoot);
    this.bossAnimParts = { emissiveMats: [] };

    // Sky dome + atmospheric fog
    this.scene.fog = new THREE.FogExp2(def.fogColor, 0.0024);
    const skyTex = createSkyDomeTexture(def.skyTop, def.skyHorizon);
    const skyGeo = new THREE.SphereGeometry(420, 28, 18);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex ?? undefined,
      color: skyTex ? 0xffffff : def.skyTop,
      side: THREE.BackSide,
      fog: false,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.envGroup.add(skyMesh);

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

    const bossGlow = new THREE.PointLight(def.accentColor, 6.5, 95, 1.4);
    bossGlow.position.set(0, 18, -def.distanceM + 14);
    this.envGroup.add(bossGlow);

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
      roughness: def.id === "kraken-ship" ? 0.25 : 0.86,
      metalness: def.id === "kraken-ship" ? 0.45 : 0.08,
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

    if (def.id === "mega-robot") {
      this.buildRobotArenaProps(def);
      this.buildMegaRobotModel();
    } else if (def.id === "fire-dragon") {
      this.buildDragonArenaProps(def);
      this.buildFireDragonModel();
    } else if (def.id === "zombot") {
      this.buildZombotArenaProps(def);
      this.buildZombotModel();
    } else {
      this.buildKrakenArenaProps(def);
      this.buildKrakenShipModel();
    }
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

  private buildRobotArenaProps(def: BossDef): void {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.9 });
    const lavaMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff4500, emissiveIntensity: 1.8, roughness: 0.35 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.72 });
    const cyanGlow = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.8 });

    // Flanking glowing magma rivers
    for (const side of [-1, 1]) {
      const river = new THREE.Mesh(new THREE.PlaneGeometry(10, 180), lavaMat);
      river.rotation.x = -Math.PI / 2;
      river.position.set(side * 34, 0.02, -90);
      this.envGroup.add(river);

      // Reactor towers
      for (const z of [-48, -88, -126]) {
        const tower = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 24, 10), steelMat);
        body.position.y = 12;
        tower.add(body);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.45, 8, 20), cyanGlow);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 18;
        tower.add(ring);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(3.5, 4.5, 10), rockMat);
        cap.position.y = 26;
        tower.add(cap);
        tower.position.set(side * 46, 0, z);
        this.envGroup.add(tower);
      }
    }

    // Volcanic backdrop ridge behind boss
    for (let i = -4; i <= 4; i++) {
      const h = 36 + Math.abs(Math.sin(i * 1.7)) * 28;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(24, h, 7), rockMat);
      peak.position.set(i * 26, h * 0.45, -def.distanceM - 45 - Math.abs(i) * 4);
      this.envGroup.add(peak);
    }
  }

  private buildMegaRobotModel(): void {
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.36, metalness: 0.78 });
    const steelMid = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.82 });
    const armorRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.35, metalness: 0.55 });
    const hazardYellow = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.35 });
    const plasmaMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 2.2, roughness: 0.15 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf97316, emissiveIntensity: 2.4 });
    this.bossAnimParts.emissiveMats?.push(plasmaMat, eyeMat);

    // Armored legs
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      const foot = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.2, 8.2), steelDark);
      foot.position.set(0, 1.1, 1.0);
      leg.add(foot);
      const shin = new THREE.Mesh(new THREE.BoxGeometry(4.2, 8.0, 4.6), steelMid);
      shin.position.y = 5.6;
      leg.add(shin);
      const knee = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 4.8, 12), hazardYellow);
      knee.rotation.z = Math.PI / 2;
      knee.position.y = 9.4;
      leg.add(knee);
      leg.position.set(side * 5.8, 0, 0);
      this.bossRoot.add(leg);
    }

    // Massive chest torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(17.5, 13.5, 10.5), steelDark);
    torso.position.set(0, 15.2, 0);
    torso.castShadow = true;
    this.bossRoot.add(torso);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(15.2, 9.5, 2.2), armorRed);
    chestPlate.position.set(0, 15.6, 4.9);
    this.bossRoot.add(chestPlate);

    // Glowing plasma reactor core
    const coreRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.7, 10, 24), steelMid);
    coreRing.position.set(0, 11.2, 5.4);
    this.bossRoot.add(coreRing);
    const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(2.8, 20, 16), plasmaMat);
    coreMesh.position.set(0, 11.2, 5.0);
    this.bossRoot.add(coreMesh);
    this.bossAnimParts.coreMesh = coreMesh;

    // Twin shoulder cannons (Left & Right weak spots)
    const buildArm = (side: number) => {
      const arm = new THREE.Group();
      arm.position.set(side * 12.2, 18.2, 0);
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(6.2, 5.8, 7.2), armorRed);
      arm.add(pauldron);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.2, 9.5, 14), steelMid);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(side * 2.0, -1.6, 3.2);
      arm.add(barrel);
      const muzzle = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.35, 8, 18), plasmaMat);
      muzzle.position.set(side * 2.0, -1.6, 8.0);
      arm.add(muzzle);
      const forearm = new THREE.Mesh(new THREE.BoxGeometry(3.6, 9.0, 3.8), steelDark);
      forearm.position.set(side * 1.4, -7.2, 0.6);
      arm.add(forearm);
      return arm;
    };
    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.bossRoot.add(leftArm, rightArm);
    this.bossAnimParts.leftWingOrArm = leftArm;
    this.bossAnimParts.rightWingOrArm = rightArm;

    // Head & glowing visor
    const head = new THREE.Group();
    head.position.set(0, 24.4, 0.6);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(8.4, 5.8, 7.0), steelMid);
    head.add(skull);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.8, 1.0), eyeMat);
    visor.position.set(0, 0.4, 3.4);
    head.add(visor);
    this.bossRoot.add(head);
    this.bossAnimParts.headOrDome = head;

    // Spinning twin-coil antenna crown
    const spinner = new THREE.Group();
    spinner.position.set(0, 28.4, 0.6);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 4.2, 10), hazardYellow);
    spinner.add(mast);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.42, 8, 22), plasmaMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 1.4;
    spinner.add(halo);
    for (const s of [-1, 1]) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), eyeMat);
      orb.position.set(s * 3.6, 1.4, 0);
      spinner.add(orb);
    }
    this.bossRoot.add(spinner);
    this.bossAnimParts.crownSpinner = spinner;
  }

  private buildDragonArenaProps(def: BossDef): void {
    const obsidian = new THREE.MeshStandardMaterial({ color: 0x1c141d, roughness: 0.92 });
    const magma = new THREE.MeshStandardMaterial({ color: 0xff6b1a, emissive: 0xff3d00, emissiveIntensity: 2.0 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.88 });

    for (const side of [-1, 1]) {
      // Glowing lava pools along canyon walls
      const lava = new THREE.Mesh(new THREE.PlaneGeometry(14, 175), magma);
      lava.rotation.x = -Math.PI / 2;
      lava.position.set(side * 36, 0.03, -95);
      this.envGroup.add(lava);

      // Ancient stone fortress pillars with flaming braziers
      for (const z of [-45, -82, -118]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.7, 16, 8), stone);
        pillar.position.set(side * 30, 8, z);
        this.envGroup.add(pillar);
        const fire = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5.2, 8), magma);
        fire.position.set(side * 30, 18.2, z);
        this.envGroup.add(fire);
      }
    }

    // Jagged obsidian canyon peaks
    for (let i = -5; i <= 5; i++) {
      const h = 38 + Math.abs(Math.cos(i * 1.4)) * 30;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(22, h, 6), obsidian);
      peak.position.set(i * 25, h * 0.45, -def.distanceM - 42 - Math.abs(i) * 5);
      this.envGroup.add(peak);
    }
  }

  private buildFireDragonModel(): void {
    const scaleRed = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.48, metalness: 0.25 });
    const scaleDark = new THREE.MeshStandardMaterial({ color: 0x450a0a, roughness: 0.58, metalness: 0.2 });
    const bellyGold = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.35 });
    const magmaMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf97316, emissiveIntensity: 2.3, roughness: 0.2 });
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 });
    this.bossAnimParts.emissiveMats?.push(magmaMat);

    // Muscular dragon torso
    const body = new THREE.Mesh(new THREE.SphereGeometry(9.2, 20, 16), scaleRed);
    body.scale.set(1.05, 1.35, 0.95);
    body.position.set(0, 12.5, 0);
    body.castShadow = true;
    this.bossRoot.add(body);

    // Golden armored chest plates + glowing magma heart
    const belly = new THREE.Mesh(new THREE.SphereGeometry(6.8, 16, 14), bellyGold);
    belly.scale.set(0.95, 1.2, 0.65);
    belly.position.set(0, 11.8, 4.4);
    this.bossRoot.add(belly);

    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(3.3, 1), magmaMat);
    heart.position.set(0, 11.8, 6.2);
    this.bossRoot.add(heart);
    this.bossAnimParts.coreMesh = heart;

    // Claws & coiled tail
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 9.5, 10), scaleDark);
      leg.position.set(side * 7.2, 4.5, 1.8);
      this.bossRoot.add(leg);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(4.2, 22, 10), scaleDark);
    tail.rotation.x = -Math.PI * 0.42;
    tail.rotation.z = 0.25;
    tail.position.set(6.5, 6.5, -10.5);
    this.bossRoot.add(tail);

    // Giant flapping dragon wings
    const buildWing = (side: number) => {
      const wing = new THREE.Group();
      wing.position.set(side * 7.5, 17.8, -1.2);
      const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.4, 21, 8), scaleDark);
      spar.rotation.z = side * -1.18;
      spar.position.set(side * 9.5, 4.2, 0);
      wing.add(spar);

      const memShape = new THREE.Shape();
      memShape.moveTo(0, 0);
      memShape.lineTo(side * 21, 7.5);
      memShape.lineTo(side * 16.5, -8.5);
      memShape.lineTo(side * 8.0, -5.2);
      memShape.lineTo(0, -10.5);
      memShape.closePath();
      const memGeo = new THREE.ShapeGeometry(memShape);
      const memMat = new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.45,
        side: THREE.DoubleSide,
        roughness: 0.65,
      });
      const membrane = new THREE.Mesh(memGeo, memMat);
      membrane.position.set(0, 1.5, -0.4);
      wing.add(membrane);

      const jointGlow = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 12), magmaMat);
      jointGlow.position.set(side * 8.2, 0.2, 1.6);
      wing.add(jointGlow);
      return wing;
    };
    const leftWing = buildWing(-1);
    const rightWing = buildWing(1);
    this.bossRoot.add(leftWing, rightWing);
    this.bossAnimParts.leftWingOrArm = leftWing;
    this.bossAnimParts.rightWingOrArm = rightWing;

    // Long neck & horned dragon head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 23.2, 2.5);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 4.5, 8.5, 12), scaleRed);
    neck.rotation.x = 0.28;
    neck.position.set(0, -2.5, -1.2);
    headGroup.add(neck);

    const skull = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.2, 9.2), scaleRed);
    skull.position.set(0, 2.5, 1.5);
    headGroup.add(skull);

    const maw = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.0, 4.2), magmaMat);
    maw.position.set(0, 0.8, 4.6);
    headGroup.add(maw);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), magmaMat);
      eye.position.set(s * 2.5, 3.6, 5.6);
      headGroup.add(eye);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(1.1, 6.8, 8), hornMat);
      horn.position.set(s * 3.1, 6.6, -0.5);
      horn.rotation.z = s * -0.35;
      horn.rotation.x = -0.3;
      headGroup.add(horn);
    }
    this.bossRoot.add(headGroup);
    this.bossAnimParts.headOrDome = headGroup;
  }

  private buildZombotArenaProps(def: BossDef): void {
    // Giant glowing full moon in night sky
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(18, 22, 18),
      new THREE.MeshBasicMaterial({ color: 0xfef9c3, fog: false }),
    );
    moon.position.set(48, 72, -230);
    this.envGroup.add(moon);

    const fenceMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.85 });
    const slimeMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, emissive: 0x65a30d, emissiveIntensity: 1.5 });
    const zSkin = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.7 });
    const zCoat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.85 });

    // Backyard picket fences & glowing slime puddles
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.2, 130), fenceMat);
      rail.position.set(side * 28, 1.6, -65);
      this.envGroup.add(rail);

      for (const z of [-38, -72]) {
        const puddle = new THREE.Mesh(new THREE.CircleGeometry(5.5, 16), slimeMat);
        puddle.rotation.x = -Math.PI / 2;
        puddle.position.set(side * 18, 0.04, z);
        this.envGroup.add(puddle);
      }
    }

    // Bouncing zombie minions flanking the arena
    const minions: THREE.Object3D[] = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const m = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 1.1), zCoat);
      body.position.y = 1.6;
      m.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), zSkin);
      head.position.y = 3.5;
      m.add(head);
      m.position.set(side * (20 + (i % 3) * 3.5), 0, -42 - i * 11);
      this.envGroup.add(m);
      minions.push(m);
    }
    this.bossAnimParts.minions = minions;

    // Dark spooky hedge wall behind Zombot
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x14331d, roughness: 0.95 });
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(180, 18, 14), hedgeMat);
    hedge.position.set(0, 9, -def.distanceM - 28);
    this.envGroup.add(hedge);
  }

  private buildZombotModel(): void {
    const mechMetal = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.42, metalness: 0.72 });
    const mechPurple = new THREE.MeshStandardMaterial({ color: 0x581c87, roughness: 0.4, metalness: 0.45 });
    const slimeGlow = new THREE.MeshStandardMaterial({ color: 0xa3e635, emissive: 0x84cc16, emissiveIntensity: 2.2 });
    const brainPink = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 0.9, roughness: 0.35 });
    const domeGlass = new THREE.MeshStandardMaterial({ color: 0xd9f99d, transparent: true, opacity: 0.36, roughness: 0.1, metalness: 0.2 });
    this.bossAnimParts.emissiveMats?.push(slimeGlow);

    // Legs
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(4.8, 9.0, 5.2), mechMetal);
      leg.position.set(s * 5.6, 4.5, 0);
      this.bossRoot.add(leg);
    }

    // Hulking Zombot torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(16.0, 12.0, 9.8), mechMetal);
    torso.position.set(0, 13.8, 0);
    torso.castShadow = true;
    this.bossRoot.add(torso);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(16.6, 2.6, 10.4), mechPurple);
    trim.position.set(0, 18.8, 0);
    this.bossRoot.add(trim);

    // Slime battery core
    const core = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 5.2, 16), slimeGlow);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 10.2, 4.6);
    this.bossRoot.add(core);
    this.bossAnimParts.coreMesh = core;

    // Giant armored pounding fists
    const buildFist = (side: number) => {
      const arm = new THREE.Group();
      arm.position.set(side * 12.6, 15.2, 1.5);
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(3.4, 14, 12), mechPurple);
      arm.add(shoulder);
      const fist = new THREE.Mesh(new THREE.BoxGeometry(5.6, 6.2, 6.4), mechMetal);
      fist.position.set(side * 0.8, -1.5, 2.8);
      arm.add(fist);
      const knuckle = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.6, 1.0), slimeGlow);
      knuckle.position.set(side * 0.8, -1.5, 6.1);
      arm.add(knuckle);
      return arm;
    };
    const leftArm = buildFist(-1);
    const rightArm = buildFist(1);
    this.bossRoot.add(leftArm, rightArm);
    this.bossAnimParts.leftWingOrArm = leftArm;
    this.bossAnimParts.rightWingOrArm = rightArm;

    // Glass brain dome cockpit + glowing green eyes
    const head = new THREE.Group();
    head.position.set(0, 22.8, 0.5);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 6.2, 3.2, 16), mechPurple);
    head.add(collar);
    const brain = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 14), brainPink);
    brain.scale.set(1.15, 0.88, 1.0);
    brain.position.y = 2.6;
    head.add(brain);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(5.2, 20, 16), domeGlass);
    dome.position.y = 2.4;
    head.add(dome);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 10), slimeGlow);
      eye.position.set(s * 2.4, -0.4, 5.2);
      head.add(eye);
    }
    this.bossRoot.add(head);
    this.bossAnimParts.headOrDome = head;
  }

  private buildKrakenArenaProps(def: BossDef): void {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 2.2 });

    // Jagged coastal sea stacks flanking the cove
    for (const side of [-1, 1]) {
      for (const z of [-55, -105, -148]) {
        const stack = new THREE.Mesh(new THREE.ConeGeometry(16, 36, 7), rockMat);
        stack.position.set(side * (44 + (z === -105 ? 6 : 0)), 16, z);
        this.envGroup.add(stack);
      }
      // Wooden pier posts near tee
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 4.2, 8), new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }));
      post.position.set(side * 6.5, 1.6, -5);
      this.envGroup.add(post);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), lanternMat);
      lamp.position.set(side * 6.5, 4.0, -5);
      this.envGroup.add(lamp);
    }

    // Horizon storm cliffs
    for (let i = -3; i <= 3; i++) {
      const cliff = new THREE.Mesh(new THREE.ConeGeometry(28, 34, 6), rockMat);
      cliff.position.set(i * 34, 14, -def.distanceM - 55);
      this.envGroup.add(cliff);
    }
  }

  private buildKrakenShipModel(): void {
    const oakDark = new THREE.MeshStandardMaterial({ color: 0x452715, roughness: 0.78 });
    const oakTrim = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.65 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.9, side: THREE.DoubleSide });
    const krakenMat = new THREE.MeshStandardMaterial({ color: 0x6b21a8, roughness: 0.42, metalness: 0.18 });
    const glowGold = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 2.2 });
    const glowTeal = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x14b8a6, emissiveIntensity: 2.0 });
    this.bossAnimParts.emissiveMats?.push(glowGold, glowTeal);

    const hullGroup = new THREE.Group();

    // Pirate galleon hull
    const hull = new THREE.Mesh(new THREE.BoxGeometry(22, 10.5, 13), oakDark);
    hull.position.set(0, 5.2, 0);
    hull.castShadow = true;
    hullGroup.add(hull);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(24, 2.2, 14), oakTrim);
    deck.position.set(0, 11.2, 0);
    hullGroup.add(deck);

    // Glowing skull figurehead core on the bow
    const skull = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 14), glowGold);
    skull.position.set(0, 10.5, 6.8);
    hullGroup.add(skull);
    this.bossAnimParts.coreMesh = skull;

    // Tall central mast, tattered sails & glowing crow's nest
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 27, 10), oakTrim);
    mast.position.set(0, 21, 0);
    hullGroup.add(mast);

    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 20, 8), oakTrim);
    yard.rotation.z = Math.PI / 2;
    yard.position.set(0, 21.5, 1.0);
    hullGroup.add(yard);

    const sail = new THREE.Mesh(new THREE.PlaneGeometry(18, 11), sailMat);
    sail.position.set(0, 17.5, 1.3);
    hullGroup.add(sail);

    const nest = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.6, 3.4, 12), oakDark);
    nest.position.set(0, 26.8, 0.5);
    hullGroup.add(nest);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 12), glowGold);
    beacon.position.set(0, 29.0, 0.5);
    hullGroup.add(beacon);

    this.bossRoot.add(hullGroup);
    this.bossAnimParts.hullGroup = hullGroup;

    // Writhing giant kraken tentacles on left & right
    const tentacles: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const tent = new THREE.Group();
      tent.position.set(side * 14.5, 0, 2.5);
      for (let seg = 0; seg < 6; seg++) {
        const r = 2.6 - seg * 0.34;
        const piece = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, 4.2, 10), krakenMat);
        piece.position.set(side * Math.sin(seg * 0.65) * 2.4, seg * 3.6 + 2.0, Math.cos(seg * 0.5) * 1.4);
        piece.rotation.z = side * (0.28 - seg * 0.14);
        tent.add(piece);
        if (seg === 3) {
          const orb = new THREE.Mesh(new THREE.SphereGeometry(1.9, 12, 10), glowTeal);
          orb.position.set(piece.position.x, piece.position.y, piece.position.z + 1.5);
          tent.add(orb);
        }
      }
      this.bossRoot.add(tent);
      tentacles.push(tent);
    }
    this.bossAnimParts.tentacles = tentacles;
  }

  private rebuildTargetZones(def: BossDef): void {
    this.clearGroup(this.zonesGroup);
    this.zones = [];
    const kids = isKidsMode();

    def.zones.forEach((zDef, idx) => {
      const r = kids ? zDef.radiusKids : zDef.radiusAdult;
      const g = new THREE.Group();
      const baseLocal = new THREE.Vector3(zDef.localOffset[0], zDef.localOffset[1], zDef.localOffset[2]);
      g.position.set(baseLocal.x, baseLocal.y, -def.distanceM + baseLocal.z + 3.6);

      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const outerRing = new THREE.Mesh(new THREE.RingGeometry(r * 0.82, r * 1.02, 32), outerMat);
      g.add(outerRing);

      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const innerRing = new THREE.Mesh(new THREE.RingGeometry(r * 0.36, r * 0.48, 24), innerMat);
      g.add(innerRing);

      const glowMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 28), glowMat);
      g.add(glowDisc);

      const badgeMat = new THREE.SpriteMaterial({ transparent: true, depthTest: false });
      const badgeSprite = new THREE.Sprite(badgeMat);
      badgeSprite.scale.set(11.5, 3.0, 1);
      badgeSprite.position.set(0, r + 2.1, 0);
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
      (z.glowDisc.material as THREE.MeshBasicMaterial).opacity = z.isActiveWeakness ? 0.34 : 0.16;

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
      '    <button class="bb-btn" data-bb-menu type="button">← Meny</button>',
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

      '<div class="bb-boss-bar">',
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
    this.bossNameEl = root.querySelector("[data-bb-name]");
    this.phaseBadgeEl = root.querySelector("[data-bb-phase]");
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

    bindClick("[data-bb-menu]", () => this.ctx.enterWorld());
    bindClick("[data-bb-restart]", () => this.loadBoss(this.activeBossIdx));
    bindClick("[data-bb-vnext]", () => this.loadBoss(this.activeBossIdx + 1));
    bindClick("[data-bb-vreplay]", () => this.loadBoss(this.activeBossIdx));
    bindClick("[data-bb-vmenu]", () => this.ctx.enterWorld());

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

    if (this.phaseBadgeEl) {
      this.phaseBadgeEl.className = "bb-phase-badge" + (this.bossPhase === 2 ? " p2" : this.bossPhase === 3 ? " p3" : "");
      if (this.bossPhase === 1) this.phaseBadgeEl.textContent = L("FAS 1", "PHASE 1");
      else if (this.bossPhase === 2) this.phaseBadgeEl.textContent = L("FAS 2 · RASANDE!", "PHASE 2 · ENRAGED!");
      else this.phaseBadgeEl.textContent = L("FAS 3 · SLUTSTRID!", "PHASE 3 · FINAL STAND!");
    }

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

  private showCallout(text: string, style: "normal" | "crit" | "phase" = "normal", duration = 2.6): void {
    if (!this.calloutEl) return;
    this.calloutEl.textContent = text;
    this.calloutEl.className = "bb-callout show" + (style === "crit" ? " crit" : style === "phase" ? " phase" : "");
    this.calloutTimer = duration;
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
    let direction = launch.direction;
    const backspinRpm = launch.backspinRpm;
    const sidespinRpm = launch.sidespinRpm;
    this.magnetTargetZone = null;

    if (kids) {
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

    this.ballState = createBallState(
      { x: 0, y: 0.14, z: 0 },
      ballSpeedMs,
      launchAngle,
      direction,
      backspinRpm,
      sidespinRpm,
    );
    this.prevBallPos.set(0, 0.14, 0);
    this.inFlight = true;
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
    const kids = isKidsMode();
    const en = getLocale() === "en";
    const def = this.bossDef;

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
      this.bossHp = Math.max(0, this.bossHp - damage);
      this.bossFlinch = hitType === "crit" ? 1.0 : 0.65;
      if (damage > this.bestShotDmg) this.bestShotDmg = damage;
      if (player) player.damage += damage;

      // Visual & audio impact explosion
      const burstCol = hitType === "crit" ? 0xfacc15 : hitType === "zone" ? 0x38bdf8 : def.accentColor;
      this.spawnShockwave(impactPos, burstCol, hitType === "crit" ? 19 : 12, 0.55);
      this.spawnDebrisBurst(impactPos, burstCol, hitType === "crit" ? 28 : 14, hitType === "crit" ? 26 : 16);
      this.fx.confettiBurst(impactPos, hitType === "crit" ? 36 : 18, 1.3);
      this.shake.kick(hitType === "crit" ? 0.55 : 0.28);

      if (hitType === "crit") {
        this.ctx.audio.cheer();
        this.ctx.audio.sparkle();
        this.showCallout(L(`💥 KRITISK TRÄFF! -${damage} HP`, `💥 CRITICAL HIT! -${damage} HP`), "crit", 2.8);
      } else if (hitType === "zone") {
        this.ctx.audio.sparkle();
        this.showCallout(L(`🎯 ZONTRÄFF! -${damage} HP`, `🎯 ZONE HIT! -${damage} HP`), "normal", 2.3);
      } else {
        this.ctx.audio.bounce(0.95);
        this.showCallout(L(`⚡ TRÄFF! -${damage} HP`, `⚡ HIT! -${damage} HP`), "normal", 2.0);
      }

      // Check boss defeat or phase escalation
      const hpFrac = this.bossHp / Math.max(1, this.bossMaxHp);
      if (this.bossHp <= 0) {
        this.triggerBossDefeat();
      } else if (hpFrac <= 0.3 && this.bossPhase < 3) {
        this.bossPhase = 3;
        this.bossRoarTimer = 1.6;
        this.shake.kick(0.75);
        this.spawnShockwave(new THREE.Vector3(0, 15, -def.distanceM + 5), 0xef4444, 34, 0.85);
        this.showCallout(L("🔥 FAS 3 — SLUTSTRID!", "🔥 PHASE 3 — FINAL STAND!"), "phase", 3.0);
      } else if (hpFrac <= 0.65 && this.bossPhase < 2) {
        this.bossPhase = 2;
        this.bossRoarTimer = 1.3;
        this.shake.kick(0.55);
        this.spawnShockwave(new THREE.Vector3(0, 15, -def.distanceM + 5), 0xf97316, 28, 0.75);
        this.showCallout(L("⚡ FAS 2 — RASANDE!", "⚡ PHASE 2 — ENRAGED!"), "phase", 2.8);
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
    const center = new THREE.Vector3(0, 15, -this.bossDef.distanceM);

    // Massive multi-wave 3D explosion
    this.shake.kick(1.1);
    this.spawnShockwave(center, 0xfacc15, 42, 1.05);
    this.spawnShockwave(center.clone().add(new THREE.Vector3(0, 6, 4)), 0xf97316, 36, 0.9);
    this.spawnDebrisBurst(center, this.bossDef.accentColor, 48, 34);
    this.spawnDebrisBurst(center.clone().add(new THREE.Vector3(0, 8, 2)), 0xfacc15, 32, 28);
    this.fx.confettiBurst(center, 80, 2.2);
    this.fx.goldCoinFountain(center, 45);
    this.ctx.audio.cheer();
    this.ctx.audio.sparkle();

    this.showCallout(L("🏆 BOSS BESEGRAD!", "🏆 BOSS DEFEATED!"), "crit", 3.5);
    setTimeout(() => {
      if (!this.disposed && this.bossDefeated) {
        this.showVictory();
      }
    }, 1500);
  }

  update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.elapsed += safeDt;
    const def = this.bossDef;

    // Callout fade timer
    if (this.calloutTimer > 0) {
      this.calloutTimer -= safeDt;
      if (this.calloutTimer <= 0 && this.calloutEl) {
        this.calloutEl.classList.remove("show");
      }
    }

    // Animate Boss & Phase Behavior
    const phaseSpeed = this.bossPhase === 1 ? 1.0 : this.bossPhase === 2 ? 1.65 : 2.3;
    const swayAmp = this.bossPhase === 1 ? 1.4 : this.bossPhase === 2 ? 3.2 : 4.8;
    const swayX = this.bossDefeated ? 0 : Math.sin(this.elapsed * 0.95 * phaseSpeed) * swayAmp;
    const bobY = this.bossDefeated ? 0 : Math.sin(this.elapsed * 1.9 * phaseSpeed) * 0.65;

    if (this.bossFlinch > 0) this.bossFlinch = Math.max(0, this.bossFlinch - safeDt * 3.2);
    if (this.bossRoarTimer > 0) this.bossRoarTimer = Math.max(0, this.bossRoarTimer - safeDt);

    if (this.bossDefeated) {
      this.defeatTimer += safeDt;
      this.bossRoot.position.y = Math.max(-28, -this.defeatTimer * 9.5);
      this.bossRoot.rotation.z = Math.min(0.6, this.defeatTimer * 0.35);
      this.bossRoot.rotation.x = Math.min(0.35, this.defeatTimer * 0.22);
      if (this.defeatTimer < 1.2 && Math.random() < safeDt * 8) {
        const rx = (Math.random() - 0.5) * 20;
        const ry = 6 + Math.random() * 18;
        this.spawnShockwave(new THREE.Vector3(rx, ry, -def.distanceM + 3), 0xf97316, 16, 0.55);
      }
    } else {
      const flinchZ = -this.bossFlinch * 2.4;
      this.bossRoot.position.set(swayX, bobY, -def.distanceM + flinchZ);
      this.bossRoot.rotation.x = -this.bossFlinch * 0.14;
      this.bossRoot.rotation.z = Math.sin(this.elapsed * 0.7 * phaseSpeed) * 0.04;
    }

    // Animate individual boss parts
    if (this.bossAnimParts.crownSpinner) {
      this.bossAnimParts.crownSpinner.rotation.y += safeDt * 2.4 * phaseSpeed;
    }
    if (this.bossAnimParts.leftWingOrArm && this.bossAnimParts.rightWingOrArm) {
      const flap = Math.sin(this.elapsed * 2.4 * phaseSpeed) * (def.id === "fire-dragon" ? 0.38 : 0.18);
      this.bossAnimParts.leftWingOrArm.rotation.z = flap;
      this.bossAnimParts.rightWingOrArm.rotation.z = -flap;
    }
    if (this.bossAnimParts.headOrDome) {
      this.bossAnimParts.headOrDome.rotation.y = Math.sin(this.elapsed * 1.1 * phaseSpeed) * 0.18;
    }
    if (this.bossAnimParts.coreMesh) {
      const pulse = 1 + Math.sin(this.elapsed * 5.0 * phaseSpeed) * 0.12;
      this.bossAnimParts.coreMesh.scale.setScalar(pulse);
    }
    if (this.bossAnimParts.hullGroup) {
      this.bossAnimParts.hullGroup.rotation.z = Math.sin(this.elapsed * 1.3 * phaseSpeed) * 0.06;
    }
    if (this.bossAnimParts.tentacles) {
      this.bossAnimParts.tentacles.forEach((t, i) => {
        t.rotation.z = Math.sin(this.elapsed * 2.2 * phaseSpeed + i * Math.PI) * 0.18;
      });
    }
    if (this.bossAnimParts.minions) {
      this.bossAnimParts.minions.forEach((m, i) => {
        m.position.y = Math.abs(Math.sin(this.elapsed * 3.8 + i * 1.1)) * 1.6;
      });
    }

    // Update weak-spot target zones (synced with boss sway + Phase 3 orbital drift on active weakness)
    const kids = isKidsMode();
    for (const z of this.zones) {
      z.group.visible = !this.bossDefeated;
      if (this.bossDefeated) continue;
      let ox = z.baseLocal.x + swayX;
      let oy = z.baseLocal.y + bobY;
      if (this.bossPhase === 3 && z.isActiveWeakness) {
        ox += Math.sin(this.elapsed * 2.4) * 3.6;
        oy += Math.cos(this.elapsed * 1.9) * 1.8;
      }
      z.worldPos.set(ox, oy, -def.distanceM + z.baseLocal.z + 3.6);
      z.group.position.copy(z.worldPos);
      z.outerRing.rotation.z += safeDt * (z.isActiveWeakness ? 1.8 : 0.7) * phaseSpeed;

      const pulse = z.isActiveWeakness ? 1.0 + Math.sin(this.elapsed * 6.5) * 0.1 : 1.0 + Math.sin(this.elapsed * 3.2) * 0.04;
      const hitBoost = z.flashTimer > 0 ? 1.32 : 1.0;
      if (z.flashTimer > 0) z.flashTimer = Math.max(0, z.flashTimer - safeDt);
      z.outerRing.scale.setScalar(pulse * hitBoost);
      z.innerRing.scale.setScalar(pulse * hitBoost);
    }

    // Step golf ball flight & check 3D zone / boss collisions
    if (this.inFlight && this.ballState) {
      this.flightTime += safeDt;
      this.prevBallPos.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);

      const res = stepBall(this.ballState, safeDt, 0.03);
      if (kids && this.magnetTargetZone && this.ballState) {
        const tz = this.magnetTargetZone.worldPos;
        const toX = tz.x - this.ballState.pos.x;
        const toY = tz.y - this.ballState.pos.y;
        const toZ = tz.z - this.ballState.pos.z;
        const dist = Math.hypot(toX, toY, toZ);
        if (dist > 0.5) {
          const spd = Math.max(40, Math.hypot(this.ballState.vel.x, this.ballState.vel.y, this.ballState.vel.z));
          const blend = Math.min(1, safeDt * (dist < 45 ? 7.5 : 3.4));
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

      // Check collision against weak-spot zones (active weakness prioritized!)
      let hitResolved = false;
      const orderedZones = [...this.zones].sort((a, b) => Number(b.isActiveWeakness) - Number(a.isActiveWeakness));
      for (const z of orderedZones) {
        const hitR = kids ? z.def.radiusKids * 1.52 + 0.8 : z.def.radiusAdult + 0.65;
        const { distSq, closest } = segmentToPointDistSq(this.prevBallPos, currPos, z.worldPos);
        if (distSq <= hitR * hitR) {
          this.resolveImpact(z.isActiveWeakness ? "crit" : "zone", closest, z);
          hitResolved = true;
          break;
        }
      }

      // Check collision against full-height boss body (y = 0..30m so stingers hitting legs/torso always register)
      if (!hitResolved) {
        const bodyZ = -def.distanceM;
        const bodyR = kids ? def.bodyRadius * 1.55 + 3.5 : def.bodyRadius + 1.0;
        const crossedBossPlane = (this.prevBallPos.z >= bodyZ - bodyR * 0.5 && currPos.z <= bodyZ + bodyR * 0.5);
        const dx = currPos.x - swayX;
        const dz = currPos.z - bodyZ;
        if ((crossedBossPlane && Math.abs(dx) <= bodyR && currPos.y >= 0 && currPos.y <= 30) || (dx * dx + dz * dz <= bodyR * bodyR && currPos.y >= 0 && currPos.y <= 30)) {
          this.resolveImpact("body", currPos.clone());
          hitResolved = true;
        }
      }

      // Miss condition: flew past boss or stopped on ground
      if (!hitResolved && (currPos.z < -def.distanceM - 28 || res.stopped || this.flightTime > 8.5)) {
        this.resolveImpact("miss", currPos);
      }
    } else if (this.resetTimer > 0) {
      this.resetTimer -= safeDt;
      if (this.resetTimer <= 0 && !this.bossDefeated) {
        this.resetBallToTee();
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
    this.camera.position.set(shakeOff.x, 3.1 + shakeOff.y, 7.2 + shakeOff.z);
    this.camera.lookAt(0, 14.5, -def.distanceM);
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: !this.inFlight && !this.bossDefeated, shot: !this.inFlight && !this.bossDefeated };
  }

  dispose(): void {
    this.disposed = true;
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
}
