// ============================================================================
// Blockkaos Story — Region 1 Quest System, Travel Splines & Persistent Progress
// Turns Blockkaos Story into a continuous WoW-style golf quest adventure.
// ============================================================================

import * as THREE from "three";


export type LocalizedText = { sv: string; en: string };

export type QuestObjectiveView = {
  id: string;
  label: LocalizedText;
  done: boolean;
  progressText?: string;
};

export type Region1PlaceSpec = {
  stageIndex: number;
  stageId: "act1-village-gate" | "act1-waterfall-bridge" | "act1-village-keep";
  title: LocalizedText;
  subtitle: LocalizedText;
  teePos: [number, number, number];
  targetPos: [number, number, number];
  turePos: [number, number, number];
  teeCamPos: [number, number, number];
  teeCamLook: [number, number, number];
  sideTargetLabel: LocalizedText;
  zMin: number;
  zMax: number;
  xpReward: number;
  rewardName: LocalizedText;
  dialogue: {
    start: LocalizedText;
    mid: LocalizedText;
    complete: LocalizedText;
  };
};

export const REGION1_ID = "region1-emerald-valley";

export const REGION1_PLACES: readonly Region1PlaceSpec[] = [
  {
    stageIndex: 0,
    stageId: "act1-village-gate",
    title: { sv: "Solbyns Port", en: "Sunlit Village Gate" },
    subtitle: { sv: "Akt 1 · Smaragddalen", en: "Act 1 · Emerald Valley" },
    teePos: [0, 2.25, 0],
    targetPos: [4, 10.0, -43],
    turePos: [-5.5, 2.0, -6.5],
    teeCamPos: [-7.5, 9.8, 14.5],
    teeCamLook: [5.0, 6.7, -46.0],
    sideTargetLabel: { sv: 'Väderkvarnens guldflöjel (+50 XP)', en: 'Windmill golden vane (+50 XP)' },
    zMin: -82,
    zMax: 10,
    xpReward: 100,
    rewardName: { sv: "Byggarens Mynt", en: "Builder's Coin" },
    dialogue: {
      start: { sv: "Ring i klockan! Öppna byporten!", en: "Ring the bell! Open the village gate!" },
      mid: { sv: "Sikta på den gyllene klockan!", en: "Aim for the golden bell!" },
      complete: { sv: "Porten är öppen! Följ mig!", en: "The gate is open! Follow me!" },
    },
  },
  {
    stageIndex: 1,
    stageId: "act1-waterfall-bridge",
    title: { sv: "Vattenfallsbron", en: "Waterfall Bridge" },
    subtitle: { sv: "Akt 1 · Smaragddalen", en: "Act 1 · Emerald Valley" },
    teePos: [-24, 7.25, -105],
    targetPos: [-20, 10.5, -150],
    turePos: [-16.5, 7.0, -116],
    teeCamPos: [26.0, 22.0, -110.0],
    teeCamLook: [-34.0, 23.5, -158.0],
    sideTargetLabel: { sv: 'Flodkistan vid bryggan (+50 XP)', en: 'River chest at the dock (+50 XP)' },
    zMin: -186,
    zMax: -82,
    xpReward: 200,
    rewardName: { sv: "Smaragdskärva", en: "Emerald Shard" },
    dialogue: {
      start: { sv: "Bron är blockerad! Tänd båda laddningarna!", en: "Bridge blocked! Ignite both charges!" },
      mid: { sv: "En laddning kvar!", en: "One charge left!" },
      complete: { sv: "Bron är fri! Mot borgen!", en: "Bridge cleared! To the keep!" },
    },
  },
  {
    stageIndex: 2,
    stageId: "act1-village-keep",
    title: { sv: "Byns Borgtorn", en: "Village Keep" },
    subtitle: { sv: "Akt 1 · Boss: Slimekungen", en: "Act 1 · Boss: Slime King" },
    teePos: [16, 18.5, -232],
    targetPos: [18, 25.5, -282],
    turePos: [27.5, 18.5, -245],
    teeCamPos: [-12.0, 21.5, -206.0],
    teeCamLook: [9.0, 34.5, -278.0],
    sideTargetLabel: { sv: 'Borgtornets guldklocka (+50 XP)', en: 'Keep tower golden bell (+50 XP)' },
    zMin: -320,
    zMax: -186,
    xpReward: 400,
    rewardName: { sv: "Smaragdnyckeln", en: "Emerald Key" },
    dialogue: {
      start: { sv: "Slimekungen har tagit borgen! Krossa kristallerna!", en: "The Slime King took the keep! Smash the crystals!" },
      mid: { sv: "Skölden är borta! Träffa kronan!", en: "Shield down! Hit the crown!" },
      complete: { sv: "Du räddade Smaragddalen!", en: "You saved Emerald Valley!" },
    },
  },
];

export const REGION1_QUEST_TARGETS = {
  bell: { x: 4, y: 10.0, z: -43, radius: 5.5, tag: "quest-bell" },
  tntLeft: { x: -24, y: 10.5, z: -146, radius: 5.5, tag: "quest-tnt-left" },
  tntRight: { x: -16, y: 10.5, z: -153, radius: 5.5, tag: "quest-tnt-right" },
  crystalLeft: { x: 8.5, y: 24.5, z: -269, radius: 5.5, tag: "quest-crystal-left" },
  crystalRight: { x: 27.5, y: 24.5, z: -269, radius: 5.5, tag: "quest-crystal-right" },
  crown: { x: 18, y: 28.5, z: -282, radius: 6.5, tag: "quest-crown" },
  sideWindmill: { x: 28, y: 22.5, z: -54, radius: 5.0, tag: "side-windmill" },
  sideChest: { x: -6, y: 4.5, z: -145, radius: 4.8, tag: "side-chest" },
  sideTowerBell: { x: 37, y: 44.0, z: -269, radius: 5.0, tag: "side-tower-bell" },
} as const;

// Two crystals and one crown. The shared quest never changes as seats rotate.
export const CROWN_HITS_REQUIRED = 1;
export function crownHitsRequired(): number { return CROWN_HITS_REQUIRED; }

export type Region1QuestState = {
  activeStage: string;
  bellRung: boolean;
  tntLeft: boolean;
  tntRight: boolean;
  crystalLeft: boolean;
  crystalRight: boolean;
  crownHits: number;
  bossDefeated: boolean;
  completed: boolean;
  rewardsClaimed: boolean;
  side0?: boolean;
  side1?: boolean;
  side2?: boolean;
};

export type StoryQuestProgress = {
  nextLandmarkId?: string;
  version: 1;
  xp: number;
  region1: Region1QuestState;
  region2: Region2QuestState;
  act2Unlocked: boolean;
  emeraldKey: boolean;
  valleyHero: boolean;
  goldenDriverTrail: boolean;
};

const STORAGE_KEY = "swingworld.blockkaos.story.quest.v1";

export function freshStoryQuestProgress(): StoryQuestProgress {
  return {
    version: 1,
    xp: 0,
    region2: { switchLeft: false, switchRight: false, pillarCyan: false, pillarMagenta: false, pillarGold: false, shoulderLeft: false, shoulderRight: false, golemCoreHits: 0, golemDefeated: false, side0: false, side1: false, side2: false, stage0Done: false, stage1Done: false, stage2Done: false, regionComplete: false },
    region1: {
      activeStage: "act1-village-gate",
      bellRung: false,
      tntLeft: false,
      tntRight: false,
      crystalLeft: false,
      crystalRight: false,
      crownHits: 0,
      bossDefeated: false,
      completed: false,
      rewardsClaimed: false,
    },
    act2Unlocked: false,
    emeraldKey: false,
    valleyHero: false,
    goldenDriverTrail: false,
  };
}

export function loadStoryQuestProgress(): StoryQuestProgress {
  const fresh = freshStoryQuestProgress();
  try {
    if (typeof localStorage === "undefined") return fresh;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as Partial<StoryQuestProgress>;
    if (!parsed || typeof parsed !== "object") return fresh;
    return {
      ...fresh,
      ...parsed,
      version: 1,
      xp: typeof parsed.xp === "number" ? parsed.xp : 0,
      region2: { ...fresh.region2, ...(parsed.region2 ?? {}) },
      region1: { ...fresh.region1, ...(parsed.region1 ?? {}) },
    };
  } catch {
    return fresh;
  }
}

export function saveStoryQuestProgress(progress: StoryQuestProgress): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function resetStoryQuestProgress(): StoryQuestProgress {
  const fresh = freshStoryQuestProgress();
  saveStoryQuestProgress(fresh);
  return fresh;
}

export function isRegion1Stage(stageIndex: number): boolean {
  return stageIndex >= 0 && stageIndex < REGION1_PLACES.length;
}

export function getRegion1Place(stageIndex: number): Region1PlaceSpec | null {
  return isRegion1Stage(stageIndex) ? REGION1_PLACES[stageIndex] : null;
}

export function getStageObjectives(progress: StoryQuestProgress, stageIndex: number): QuestObjectiveView[] {
  const r1 = progress.region1;
  if (stageIndex === 0) {
    return [
      {
        id: "bell",
        label: { sv: "Ring i den gyllene klockan", en: "Ring the golden bell" },
        done: r1.bellRung,
      },
    ];
  }
  if (stageIndex === 1) {
    return [
      {
        id: "tnt-left",
        label: { sv: "Vänster sprängladdning", en: "Left TNT charge" },
        done: r1.tntLeft,
      },
      {
        id: "tnt-right",
        label: { sv: "Höger sprängladdning", en: "Right TNT charge" },
        done: r1.tntRight,
      },
    ];
  }
  if (stageIndex === 2) {
    return [
      {
        id: "crystal-left",
        label: { sv: "Vänster sköldkristall", en: "Left shield crystal" },
        done: r1.crystalLeft,
      },
      {
        id: "crystal-right",
        label: { sv: "Höger sköldkristall", en: "Right shield crystal" },
        done: r1.crystalRight,
      },
      {
        id: "crown",
        label: { sv: "Träffa Slimekungens krona", en: "Strike Slime King's crown" },
        done: r1.bossDefeated,
        progressText: Math.min(r1.crownHits, crownHitsRequired()) + "/" + crownHitsRequired(),
      },
    ];
  }
  return [];
}

export function isRegion1StageComplete(progress: StoryQuestProgress, stageIndex: number): boolean {
  const r1 = progress.region1;
  if (stageIndex === 0) return r1.bellRung;
  if (stageIndex === 1) return r1.tntLeft && r1.tntRight;
  if (stageIndex === 2) return r1.bossDefeated;
  return false;
}

export function getTureDialogue(progress: StoryQuestProgress, stageIndex: number, shotsTaken: number): LocalizedText | null {
  const place = getRegion1Place(stageIndex);
  if (!place) return null;
  const r1 = progress.region1;
  if (isRegion1StageComplete(progress, stageIndex)) return place.dialogue.complete;
  if (stageIndex === 0) return shotsTaken > 0 ? place.dialogue.mid : place.dialogue.start;
  if (stageIndex === 1) return r1.tntLeft || r1.tntRight ? place.dialogue.mid : place.dialogue.start;
  if (stageIndex === 2) return r1.crystalLeft && r1.crystalRight ? place.dialogue.mid : place.dialogue.start;
  return place.dialogue.start;
}

export type QuestHitResult = {
  changed: boolean;
  stageCompleted: boolean;
  regionCompleted: boolean;
  callout?: LocalizedText;
};

/**
 * Process a ball impact or voxel explosion against Region 1 quest targets.
 * Deduplicates crown hits per shotId so one shot counts as at most one crown strike.
 */
export function applyQuestHit(
  progress: StoryQuestProgress,
  stageIndex: number,
  shotId: number,
  hitTag: string | undefined,
  pos: [number, number, number],
  hitRadius: number,
  crownedShots: Set<number>,
): QuestHitResult {
  const r1 = progress.region1;
  let changed = false;
  let callout: LocalizedText | undefined;

  const near = (t: { x: number; y: number; z: number; radius: number; tag: string }) => {
    if (hitTag === t.tag) return true;
    const d = Math.hypot(pos[0] - t.x, pos[1] - t.y, pos[2] - t.z);
    return d <= t.radius + hitRadius * 0.45;
  };

  if (stageIndex === 0 && !r1.side0 && near(REGION1_QUEST_TARGETS.sideWindmill)) {
    r1.side0 = true; progress.xp += 50; changed = true;
    callout = { sv: "BONUS! Väderkvarnens flöjel! +50 XP", en: "BONUS! Windmill vane! +50 XP" };
  }
  if (stageIndex === 1 && !r1.side1 && near(REGION1_QUEST_TARGETS.sideChest)) {
    r1.side1 = true; progress.xp += 50; changed = true;
    callout = { sv: "BONUS! Flodkistan hittad! +50 XP", en: "BONUS! River chest found! +50 XP" };
  }
  if (stageIndex === 2 && !r1.side2 && near(REGION1_QUEST_TARGETS.sideTowerBell)) {
    r1.side2 = true; progress.xp += 50; changed = true;
    callout = { sv: "BONUS! Borgklockan ringde! +50 XP", en: "BONUS! Tower bell rung! +50 XP" };
  }
  if (stageIndex === 0 && !r1.bellRung) {
    if (near(REGION1_QUEST_TARGETS.bell)) {
      r1.bellRung = true;
      progress.xp = Math.max(progress.xp, 100);
      changed = true;
      callout = { sv: "DING-DONG! Byporten öppnas! +100 XP", en: "DING-DONG! Village gate opens! +100 XP" };
    }
  } else if (stageIndex === 1) {
    if (!r1.tntLeft && near(REGION1_QUEST_TARGETS.tntLeft)) {
      r1.tntLeft = true;
      changed = true;
      callout = r1.tntRight
        ? { sv: "BRON ÄR FRI! +200 XP", en: "BRIDGE CLEARED! +200 XP" }
        : { sv: "Vänster laddning sprängd! En kvar!", en: "Left charge blown! One left!" };
    }
    if (!r1.tntRight && near(REGION1_QUEST_TARGETS.tntRight)) {
      r1.tntRight = true;
      changed = true;
      callout = r1.tntLeft
        ? { sv: "BRON ÄR FRI! +200 XP", en: "BRIDGE CLEARED! +200 XP" }
        : { sv: "Höger laddning sprängd! En kvar!", en: "Right charge blown! One left!" };
    }
    if (r1.tntLeft && r1.tntRight) {
      progress.xp = Math.max(progress.xp, 300);
    }
  } else if (stageIndex === 2 && !r1.bossDefeated) {
    if (!r1.crystalLeft && near(REGION1_QUEST_TARGETS.crystalLeft)) {
      r1.crystalLeft = true;
      changed = true;
      callout = r1.crystalRight
        ? { sv: "SKÖLDEN NERE! Träffa kronan!", en: "SHIELD DOWN! Hit the crown!" }
        : { sv: "Vänster kristall krossad!", en: "Left crystal shattered!" };
    }
    if (!r1.crystalRight && near(REGION1_QUEST_TARGETS.crystalRight)) {
      r1.crystalRight = true;
      changed = true;
      callout = r1.crystalLeft
        ? { sv: "SKÖLDEN NERE! Träffa kronan!", en: "SHIELD DOWN! Hit the crown!" }
        : { sv: "Höger kristall krossad!", en: "Right crystal shattered!" };
    }
    if (r1.crystalLeft && r1.crystalRight && !crownedShots.has(shotId) && (near(REGION1_QUEST_TARGETS.crown) || hitTag === "p3-boss")) {
      crownedShots.add(shotId);
      r1.crownHits++;
      changed = true;
      if (r1.crownHits >= crownHitsRequired()) {
        r1.bossDefeated = true;
        r1.completed = true;
        if (!r1.rewardsClaimed) {
          r1.rewardsClaimed = true;
          progress.xp = Math.max(progress.xp, 700);
          progress.act2Unlocked = true;
          progress.emeraldKey = true;
          progress.valleyHero = true;
          progress.goldenDriverTrail = true;
        }
        callout = { sv: "SLIMEKUNGEN BESEGRAD! SMARAGDDALEN KLAR!", en: "SLIME KING DEFEATED! EMERALD VALLEY CLEAR!" };
      } else {
        callout = {
          sv: "KRONTRÄFF! (" + r1.crownHits + "/" + crownHitsRequired() + ")",
          en: "CROWN HIT! (" + r1.crownHits + "/" + crownHitsRequired() + ")",
        };
      }
    }
  }

  const stageCompleted = isRegion1StageComplete(progress, stageIndex);
  const regionCompleted = stageIndex === 2 && r1.bossDefeated;
  if (changed) saveStoryQuestProgress(progress);
  return { changed, stageCompleted, regionCompleted, callout };
}

/**
 * Fallback completion when destruction threshold is reached on a Region 1 stage
 * so existing destruction-based play & automated playthroughs never soft-lock.
 */
export function completeRegion1StageByDestruction(progress: StoryQuestProgress, stageIndex: number): boolean {
  const r1 = progress.region1;
  if (stageIndex === 0 && !r1.bellRung) {
    r1.bellRung = true;
    progress.xp = Math.max(progress.xp, 100);
    saveStoryQuestProgress(progress);
    return true;
  }
  if (stageIndex === 1 && !(r1.tntLeft && r1.tntRight)) {
    r1.tntLeft = true;
    r1.tntRight = true;
    progress.xp = Math.max(progress.xp, 300);
    saveStoryQuestProgress(progress);
    return true;
  }
  if (stageIndex === 2 && !r1.bossDefeated) {
    r1.crystalLeft = true;
    r1.crystalRight = true;
    r1.crownHits = crownHitsRequired();
    r1.bossDefeated = true;
    r1.completed = true;
    if (!r1.rewardsClaimed) {
      r1.rewardsClaimed = true;
      progress.xp = Math.max(progress.xp, 700);
      progress.act2Unlocked = true;
      progress.emeraldKey = true;
      progress.valleyHero = true;
      progress.goldenDriverTrail = true;
    }
    saveStoryQuestProgress(progress);
    return true;
  }
  return false;
}

/** Reset a single stage's transient flags when the player explicitly replays/rebuilds it. */
export type Region1RingId = "bell" | "tntLeft" | "tntRight" | "crystalLeft" | "crystalRight" | "crown";

/**
 * Target rings: only the active quest's rings show, and a ring disappears the moment its own
 * target is hit. Castle rings (crystals, crown) never show before the bridge is repaired.
 */
export function region1RingVisible(r1: Region1QuestState, ring: Region1RingId): boolean {
  const bridgeDone = r1.tntLeft && r1.tntRight;
  if (!r1.bellRung) return ring === "bell";
  if (!bridgeDone) {
    if (ring === "tntLeft") return !r1.tntLeft;
    if (ring === "tntRight") return !r1.tntRight;
    return false;
  }
  if (r1.bossDefeated) return false;
  if (ring === "crystalLeft") return !r1.crystalLeft;
  if (ring === "crystalRight") return !r1.crystalRight;
  if (ring === "crown") return r1.crystalLeft && r1.crystalRight && r1.crownHits === 0;
  return false;
}

/** Bell hoist: 0 = hanging in the gate, 1 = raised into the belfry above the gate roof. */
export const BELL_HOIST_LIFT = 12.0;
export const BELL_SWING_END = 3.2;
export const BELL_HOIST_SECONDS = 1.0;

export function resetRegion1StageObjectives(progress: StoryQuestProgress, stageIndex: number): void {
  const r1 = progress.region1;
  if (stageIndex === 0) {
    r1.bellRung = false;
  } else if (stageIndex === 1) {
    r1.tntLeft = false;
    r1.tntRight = false;
  } else if (stageIndex === 2) {
    r1.crystalLeft = false;
    r1.crystalRight = false;
    r1.crownHits = 0;
    r1.bossDefeated = false;
  }
}

// ============================================================================
// Camera Travel Splines along the Valley Road (No Hard Cuts!)
// ============================================================================

const TRAVEL_CURVE_0_TO_1 = new THREE.CatmullRomCurve3(
  [
    // 6-8 m above the road (ground 2 -> 7 along this leg). The village bell is hoisted into the
    // belfry above the gate roof before travel starts, so the gate is passed level at ~10 (7 m up),
    // centred between the jambs. After the gate the road bends left past a blue-roofed house
    // (x -8..4, z -83..-90, roof ~18): the path swings left early to stay >= 5 m from it.
    new THREE.Vector3(0, 9.4, 12.5),
    new THREE.Vector3(3, 9.8, -22),
    new THREE.Vector3(3.8, 10.0, -35),
    new THREE.Vector3(4, 10.0, -43.5),
    new THREE.Vector3(4.2, 10.6, -52),
    new THREE.Vector3(1.5, 12.4, -60),
    new THREE.Vector3(-9, 14.2, -70),
    new THREE.Vector3(-16.5, 14.6, -80),
    new THREE.Vector3(-20.5, 14.4, -87),
    new THREE.Vector3(-24, 14.2, -92.5),
  ],
  false,
  "centripetal",
);

const TRAVEL_CURVE_1_TO_2 = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(-24, 13.45, -92.5),
    new THREE.Vector3(-23, 15.0, -124),
    new THREE.Vector3(-20, 17.5, -150),
    new THREE.Vector3(-13, 23.5, -172),
    new THREE.Vector3(2, 25.0, -195),
    new THREE.Vector3(16, 25.0, -211),
    new THREE.Vector3(22, 24.45, -214.5),
  ],
  false,
  "centripetal",
);

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export type CameraTravelSample = {
  pos: [number, number, number];
  look: [number, number, number];
};

export function sampleRegion1CameraTravel(fromStage: number, toStage: number, rawT: number): CameraTravelSample | null {
  const curve =
    fromStage === 0 && toStage === 1
      ? TRAVEL_CURVE_0_TO_1
      : fromStage === 1 && toStage === 2
        ? TRAVEL_CURVE_1_TO_2
        : null;
  if (!curve) return null;

  const u = smoothstep(rawT);
  const p = curve.getPointAt(u);
  const ahead = curve.getPointAt(Math.min(1, u + 0.14));

  // Target of the destination stage so the camera smoothly frames the next quest on arrival
  const dest = REGION1_PLACES[toStage];
  const destLook = new THREE.Vector3(dest.targetPos[0], dest.targetPos[1] - 1, dest.targetPos[2]);

  // Brief scenic glance toward the 33m waterfall when crossing the stone bridge (1 -> 2)
  // Look at the next landmark the whole trip so it stays in the frame centre.
  let look = destLook.clone();
  void ahead;
  if (fromStage === 0 && toStage === 1) {
    // The bridge lies far left of the gate, so looking straight at it while approaching the gate
    // swings the view left and the gate's left jamb fills the left of the picture (camera z ~ -30).
    // Look through the gate opening until the camera is past it, then turn to the bridge.
    const gateLook = new THREE.Vector3(4, 9.0, -60);
    const w = p.z > -48 ? 1 : p.z < -60 ? 0 : (p.z + 60) / 12;
    look.lerp(gateLook, w);
  }
  if (fromStage === 1 && toStage === 2 && u > 0.22 && u < 0.58) {
    const wWeight = Math.sin(((u - 0.22) / 0.36) * Math.PI) * 0.45;
    look.lerp(new THREE.Vector3(-48, 16, -153), wWeight);
  }

  return {
    pos: [p.x, p.y, p.z],
    look: [look.x, look.y, look.z],
  };
}


export function isStageSideDone(progress: StoryQuestProgress, stageIndex: number): boolean {
  if (stageIndex === 0) return Boolean(progress.region1.side0);
  if (stageIndex === 1) return Boolean(progress.region1.side1);
  if (stageIndex === 2) return Boolean(progress.region1.side2);
  return false;
}

export function isStageQuestDone(progress: StoryQuestProgress, stageIndex: number): boolean {
  if (stageIndex === 0) return progress.region1.bellRung;
  if (stageIndex === 1) return progress.region1.tntLeft && progress.region1.tntRight;
  if (stageIndex === 2) return progress.region1.bossDefeated;
  return false;
}

// ============================================================================
// REGION 2 — KRISTALLGRUVAN / CRYSTAL MINES (Stages 3, 4, 5)
// ============================================================================

export type Region2PlaceSpec = {
  stageIndex: number;
  stageId: "act2-cave-entrance" | "act2-crystal-cathedral" | "act2-golem-vault";
  title: LocalizedText;
  subtitle: LocalizedText;
  teePos: [number, number, number];
  targetPos: [number, number, number];
  majaPos: [number, number, number];
  teeCamPos: [number, number, number];
  teeCamLook: [number, number, number];
  sideTargetLabel: LocalizedText;
  zMin: number;
  zMax: number;
  xpReward: number;
  rewardName: LocalizedText;
  dialogue: {
    start: LocalizedText;
    mid: LocalizedText;
    complete: LocalizedText;
  };
};

export const REGION2_ID = "region2-crystal-mines";

export const REGION2_PLACES: readonly Region2PlaceSpec[] = [
  {
    stageIndex: 3,
    stageId: "act2-cave-entrance",
    title: { sv: "Övergivna Dagbrottet", en: "Abandoned Quarry" },
    subtitle: { sv: "Akt 2 · Kristallgruvan", en: "Act 2 · Crystal Mines" },
    teePos: [0, 12.25, 0],
    targetPos: [0, 7.5, -48],
    majaPos: [-7.5, 12.0, -9.0],
    // High terraced quarry rim looking diagonally down into pit, trestle bridge, giant cyan spire & twin switches
    teeCamPos: [-12.0, 21.5, 16.0],
    teeCamLook: [4.0, 10.5, -52.0],
    sideTargetLabel: { sv: "Kranens guldlykta (+50 XP)", en: "Crane golden lantern (+50 XP)" },
    zMin: -96,
    zMax: 30,
    xpReward: 150,
    rewardName: { sv: "Gruvväxelns Nyckel", en: "Quarry Switch Key" },
    dialogue: {
      start: { sv: "Slå om båda spårväxlarna så rullar malmvagnen!", en: "Hit both track switches to roll the ore cart!" },
      mid: { sv: "En spårväxel kvar! Sikta mot rälsen!", en: "One switch left! Aim for the rails!" },
      complete: { sv: "Wohoo! Malmvagnen rullar! In i Resonanshallen!", en: "Wohoo! Ore cart rolling! Into Resonance Hall!" },
    },
  },
  {
    stageIndex: 4,
    stageId: "act2-crystal-cathedral",
    title: { sv: "Resonanshallen", en: "Resonance Hall" },
    subtitle: { sv: "Akt 2 · Kristallgruvan", en: "Act 2 · Crystal Mines" },
    teePos: [0, 8.25, -118],
    targetPos: [0, 14.0, -172],
    majaPos: [9.5, 8.0, -130],
    // Wide sunlit open-roof Crystal Cathedral amphitheater across cyan lagoon toward 3 giant glowing resonance pillars
    teeCamPos: [14.0, 18.0, -104.0],
    teeCamLook: [-2.0, 16.5, -176.0],
    sideTargetLabel: { sv: "Svävande ametistgeod (+50 XP)", en: "Floating amethyst geode (+50 XP)" },
    zMin: -215,
    zMax: -96,
    xpReward: 250,
    rewardName: { sv: "Resonanskristall", en: "Resonance Crystal" },
    dialogue: {
      start: { sv: "Klangspel! Träffa alla tre färgade kristallpelare!", en: "Chime time! Strike all three colored crystal pillars!" },
      mid: { sv: "Vilken klang! Fortsätt med nästa kristallpelare!", en: "What a chime! Hit the remaining crystal pillar!" },
      complete: { sv: "Valvet öppnar sig! Fram mot Kristalldammen!", en: "The vault opens! Onward to the Crystal Dam!" },
    },
  },
  {
    stageIndex: 5,
    stageId: "act2-golem-vault",
    title: { sv: "Kristalldammen & Golemen", en: "Crystal Dam & The Golem" },
    subtitle: { sv: "Akt 2 · Boss: Kristallgolemen", en: "Act 2 · Boss: Crystal Golem" },
    teePos: [0, 14.25, -236],
    targetPos: [0, 22.0, -296],
    majaPos: [-10.0, 14.0, -250],
    // Grand wide-angle overlook across azure dam reservoir looking UP at 20m Crystal Golem & 68m Turquoise Spire
    teeCamPos: [-10.0, 21.0, -220.0],
    teeCamLook: [2.0, 23.8, -296.0],
    sideTargetLabel: { sv: "Dammens sprickventil (+50 XP)", en: "Cracked dam valve (+50 XP)" },
    zMin: -340,
    zMax: -215,
    xpReward: 500,
    rewardName: { sv: "Kristallhjärtat", en: "Crystal Heartstone" },
    dialogue: {
      start: { sv: "Kristallgolemen vaktar hissen! Krossa hans axelskydd först!", en: "The Crystal Golem guards the lift! Smash his shoulder armor first!" },
      mid: { sv: "Hans cyan-hjärta är blottat! Slå rakt in i kärnan!", en: "His cyan core is exposed! Strike straight into his heart!" },
      complete: { sv: "BINGO! Hissen till Himmelstopparna är igång!", en: "BINGO! The Sky Peaks elevator is powered up!" },
    },
  },
];

export const REGION2_QUEST_TARGETS = {
  switchLeft: { x: -11, y: 8.5, z: -48, radius: 5.5, tag: "r2-switch-left" },
  switchRight: { x: 11, y: 8.5, z: -48, radius: 5.5, tag: "r2-switch-right" },
  pillarCyan: { x: -16, y: 15.0, z: -172, radius: 6.0, tag: "r2-pillar-cyan" },
  pillarMagenta: { x: 0, y: 17.5, z: -178, radius: 6.0, tag: "r2-pillar-magenta" },
  pillarGold: { x: 16, y: 15.0, z: -172, radius: 6.0, tag: "r2-pillar-gold" },
  shoulderLeft: { x: -9, y: 39.45, z: -294, radius: 5.8, tag: "r2-shoulder-left" },
  shoulderRight: { x: 9, y: 39.45, z: -294, radius: 5.8, tag: "r2-shoulder-right" },
  golemCore: { x: 0, y: 33.4, z: -292.2, radius: 6.2, tag: "r2-golem-core" },
  // Optional side targets (+50 XP each)
  sideCrane: { x: 22, y: 16.5, z: -42, radius: 4.8, tag: "r2-side-crane" },
  sideGeode: { x: -22, y: 22.0, z: -158, radius: 5.0, tag: "r2-side-geode" },
  sideDam: { x: 20, y: 15.0, z: -272, radius: 5.0, tag: "r2-side-dam" },
} as const;

export type Region2QuestState = {
  switchLeft: boolean;
  switchRight: boolean;
  pillarCyan: boolean;
  pillarMagenta: boolean;
  pillarGold: boolean;
  shoulderLeft: boolean;
  shoulderRight: boolean;
  golemCoreHits: number;
  golemDefeated: boolean;
  side0: boolean;
  side1: boolean;
  side2: boolean;
  stage0Done: boolean;
  stage1Done: boolean;
  stage2Done: boolean;
  regionComplete: boolean;
};

export function isRegion2Stage(stageIndex: number): boolean {
  return stageIndex >= 3 && stageIndex <= 5;
}

export function getRegion2Place(stageIndex: number): Region2PlaceSpec {
  const local = Math.max(0, Math.min(REGION2_PLACES.length - 1, stageIndex - 3));
  return REGION2_PLACES[local];
}

export function getRegion2Objectives(progress: StoryQuestProgress, stageIndex: number): QuestObjectiveView[] {
  const r2 = progress.region2;
  if (stageIndex === 3) {
    return [
      { id: "r2-sw-l", label: { sv: "Vänster spårväxel", en: "Left track switch" }, done: r2.switchLeft },
      { id: "r2-sw-r", label: { sv: "Höger spårväxel", en: "Right track switch" }, done: r2.switchRight },
    ];
  }
  if (stageIndex === 4) {
    return [
      { id: "r2-p-c", label: { sv: "Cyan resonanspelare", en: "Cyan resonance pillar" }, done: r2.pillarCyan },
      { id: "r2-p-m", label: { sv: "Ametist resonanspelare", en: "Amethyst resonance pillar" }, done: r2.pillarMagenta },
      { id: "r2-p-g", label: { sv: "Guld resonanspelare", en: "Gold resonance pillar" }, done: r2.pillarGold },
    ];
  }
  return [
    { id: "r2-sh-l", label: { sv: "Vänster kristallaxel", en: "Left crystal shoulder" }, done: r2.shoulderLeft },
    { id: "r2-sh-r", label: { sv: "Höger kristallaxel", en: "Right crystal shoulder" }, done: r2.shoulderRight },
    {
      id: "r2-core",
      label: { sv: "Krossa Golemens cyan-hjärta", en: "Shatter the Golem's cyan core" },
      done: r2.golemDefeated,
      progressText: r2.golemCoreHits + "/2",
    },
  ];
}

export function getMajaDialogue(progress: StoryQuestProgress, stageIndex: number): LocalizedText {
  const place = getRegion2Place(stageIndex);
  const r2 = progress.region2;
  if (stageIndex === 3) {
    if (r2.stage0Done) return place.dialogue.complete;
    if (r2.switchLeft || r2.switchRight) return place.dialogue.mid;
    return place.dialogue.start;
  }
  if (stageIndex === 4) {
    if (r2.stage1Done) return place.dialogue.complete;
    if (r2.pillarCyan || r2.pillarMagenta || r2.pillarGold) return place.dialogue.mid;
    return place.dialogue.start;
  }
  if (r2.golemDefeated) return place.dialogue.complete;
  if (r2.shoulderLeft && r2.shoulderRight) return place.dialogue.mid;
  return place.dialogue.start;
}

export function isRegion2StageDone(progress: StoryQuestProgress, stageIndex: number): boolean {
  const r2 = progress.region2;
  if (stageIndex === 3) return r2.stage0Done;
  if (stageIndex === 4) return r2.stage1Done;
  if (stageIndex === 5) return r2.stage2Done;
  return false;
}

export function isRegion2SideDone(progress: StoryQuestProgress, stageIndex: number): boolean {
  const r2 = progress.region2;
  if (stageIndex === 3) return r2.side0;
  if (stageIndex === 4) return r2.side1;
  if (stageIndex === 5) return r2.side2;
  return false;
}

export function applyRegion2QuestHit(
  progress: StoryQuestProgress,
  stageIndex: number,
  hitTag: string | undefined,
  hitPos: { x: number; y: number; z: number },
): { stageCompleted: boolean; regionCompleted: boolean; xpGained: number; eventTitle?: LocalizedText } {
  const r2 = progress.region2;
  let stageCompleted = false;
  let regionCompleted = false;
  let xpGained = 0;
  let eventTitle: LocalizedText | undefined;

  const near = (t: { x: number; y: number; z: number; radius: number }) =>
    Math.hypot(hitPos.x - t.x, hitPos.y - t.y, hitPos.z - t.z) <= t.radius;

  if (stageIndex === 3) {
    if (!r2.side0 && (hitTag === REGION2_QUEST_TARGETS.sideCrane.tag || near(REGION2_QUEST_TARGETS.sideCrane))) {
      r2.side0 = true; xpGained += 50; eventTitle = { sv: "Kranens guldlykta! +50 XP", en: "Crane golden lantern! +50 XP" };
    }
    if (!r2.switchLeft && (hitTag === REGION2_QUEST_TARGETS.switchLeft.tag || near(REGION2_QUEST_TARGETS.switchLeft))) {
      r2.switchLeft = true; xpGained += 60; eventTitle = { sv: "Vänster spårväxel omslagen!", en: "Left track switch flipped!" };
    }
    if (!r2.switchRight && (hitTag === REGION2_QUEST_TARGETS.switchRight.tag || near(REGION2_QUEST_TARGETS.switchRight))) {
      r2.switchRight = true; xpGained += 60; eventTitle = { sv: "Höger spårväxel omslagen!", en: "Right track switch flipped!" };
    }
    if (!r2.stage0Done && r2.switchLeft && r2.switchRight) {
      r2.stage0Done = true; stageCompleted = true; xpGained += 150;
      eventTitle = { sv: "Malmvagnen rullar! Dagbrottet klart!", en: "Ore cart rolling! Quarry cleared!" };
    }
  } else if (stageIndex === 4) {
    if (!r2.side1 && (hitTag === REGION2_QUEST_TARGETS.sideGeode.tag || near(REGION2_QUEST_TARGETS.sideGeode))) {
      r2.side1 = true; xpGained += 50; eventTitle = { sv: "Ametistgeod krossad! +50 XP", en: "Amethyst geode smashed! +50 XP" };
    }
    if (!r2.pillarCyan && (hitTag === REGION2_QUEST_TARGETS.pillarCyan.tag || near(REGION2_QUEST_TARGETS.pillarCyan))) {
      r2.pillarCyan = true; xpGained += 70; eventTitle = { sv: "Cyan kristall sjunger!", en: "Cyan crystal chimes!" };
    }
    if (!r2.pillarMagenta && (hitTag === REGION2_QUEST_TARGETS.pillarMagenta.tag || near(REGION2_QUEST_TARGETS.pillarMagenta))) {
      r2.pillarMagenta = true; xpGained += 70; eventTitle = { sv: "Ametist kristall sjunger!", en: "Amethyst crystal chimes!" };
    }
    if (!r2.pillarGold && (hitTag === REGION2_QUEST_TARGETS.pillarGold.tag || near(REGION2_QUEST_TARGETS.pillarGold))) {
      r2.pillarGold = true; xpGained += 70; eventTitle = { sv: "Guldkristall sjunger!", en: "Gold crystal chimes!" };
    }
    if (!r2.stage1Done && r2.pillarCyan && r2.pillarMagenta && r2.pillarGold) {
      r2.stage1Done = true; stageCompleted = true; xpGained += 250;
      eventTitle = { sv: "Resonansvalvet öppnas!", en: "Resonance vault opens!" };
    }
  } else if (stageIndex === 5) {
    if (!r2.side2 && (hitTag === REGION2_QUEST_TARGETS.sideDam.tag || near(REGION2_QUEST_TARGETS.sideDam))) {
      r2.side2 = true; xpGained += 50; eventTitle = { sv: "Dammens sprickventil träffad! +50 XP", en: "Cracked dam valve hit! +50 XP" };
    }
    if (!r2.shoulderLeft && (hitTag === REGION2_QUEST_TARGETS.shoulderLeft.tag || near(REGION2_QUEST_TARGETS.shoulderLeft))) {
      r2.shoulderLeft = true; xpGained += 90; eventTitle = { sv: "Vänster axelpansar krossat!", en: "Left shoulder armor shattered!" };
    }
    if (!r2.shoulderRight && (hitTag === REGION2_QUEST_TARGETS.shoulderRight.tag || near(REGION2_QUEST_TARGETS.shoulderRight))) {
      r2.shoulderRight = true; xpGained += 90; eventTitle = { sv: "Höger axelpansar krossat!", en: "Right shoulder armor shattered!" };
    }
    const coreHit = hitTag === REGION2_QUEST_TARGETS.golemCore.tag || near(REGION2_QUEST_TARGETS.golemCore);
    if (!r2.golemDefeated && coreHit && r2.shoulderLeft && r2.shoulderRight) {
      r2.golemCoreHits = Math.min(2, r2.golemCoreHits + 1);
      xpGained += 120;
      if (r2.golemCoreHits >= 2) {
        r2.golemDefeated = true; r2.stage2Done = true; r2.regionComplete = true;
        stageCompleted = true; regionCompleted = true; xpGained += 500;
        eventTitle = { sv: "KRISTALLGOLEMEN BESEGRAD!", en: "CRYSTAL GOLEM DEFEATED!" };
      } else {
        eventTitle = { sv: "Träff i cyan-hjärtat (1/2)!", en: "Cyan core hit (1/2)!" };
      }
    }
  }

  progress.xp += xpGained;
  return { stageCompleted, regionCompleted, xpGained, eventTitle };
}

export function sampleRegion2CameraTravel(
  fromStage: number,
  toStage: number,
  tRaw: number,
): { pos: [number, number, number]; look: [number, number, number] } {
  const t = Math.max(0, Math.min(1, tRaw));
  const ease = t * t * (3 - 2 * t);
  let pts: THREE.Vector3[];
  let looks: THREE.Vector3[];
  if (fromStage === 2 && toStage === 3) {
    // No-cut portal arrival gliding straight out of the Emerald Portal into the sunlit Crystal Quarry!
    pts = [
      new THREE.Vector3(0, 15.5, 24),
      new THREE.Vector3(-4, 19.5, 20),
      new THREE.Vector3(-12.0, 21.5, 16.0),
    ];
    looks = [
      new THREE.Vector3(0, 14.0, -25),
      new THREE.Vector3(2, 12.5, -45),
      new THREE.Vector3(4.0, 10.5, -52.0),
    ];
  } else if (fromStage === 3 && toStage === 4) {
    // Sweeping minecart-trestle flyover from Abandoned Quarry into sunlit Resonance Hall!
    pts = [
      new THREE.Vector3(-12.0, 21.5, 16.0),
      new THREE.Vector3(-4.0, 26.0, -32.0),
      new THREE.Vector3(10.0, 24.0, -76.0),
      new THREE.Vector3(14.0, 18.0, -104.0),
    ];
    looks = [
      new THREE.Vector3(4.0, 10.5, -52.0),
      new THREE.Vector3(0.0, 14.0, -108.0),
      new THREE.Vector3(-2.0, 16.0, -158.0),
      new THREE.Vector3(-2.0, 16.5, -176.0),
    ];
  } else {
    // Soaring cathedral-arch flight from Resonance Hall out to Crystal Dam & Golem Vault!
    pts = [
      new THREE.Vector3(14.0, 18.0, -104.0),
      new THREE.Vector3(8.0, 28.0, -158.0),
      new THREE.Vector3(-4.0, 27.0, -196.0),
      new THREE.Vector3(-10.0, 21.0, -220.0),
    ];
    looks = [
      new THREE.Vector3(-2.0, 16.5, -176.0),
      new THREE.Vector3(0.0, 22.0, -238.0),
      new THREE.Vector3(1.0, 25.0, -280.0),
      new THREE.Vector3(2.0, 27.0, -296.0),
    ];
  }
  const posCurve = new THREE.CatmullRomCurve3(pts);
  const lookCurve = new THREE.CatmullRomCurve3(looks);
  const p = posCurve.getPoint(ease);
  const l = lookCurve.getPoint(ease);
  return { pos: [p.x, p.y, p.z], look: [l.x, l.y, l.z] };
}
