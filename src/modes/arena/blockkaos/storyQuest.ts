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
    teeCamLook: [5.0, 9.5, -46.0],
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
    teeCamPos: [-4.5, 13.2, -124.5],
    teeCamLook: [-31.0, 16.0, -156.0],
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
    teePos: [22, 18.25, -227],
    targetPos: [18, 25.5, -282],
    turePos: [27.5, 18.5, -245],
    teeCamPos: [30.5, 21.0, -228.0],
    teeCamLook: [17.0, 29.0, -284.0],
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

export const CROWN_HITS_REQUIRED = 2;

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
  version: 1;
  xp: number;
  region1: Region1QuestState;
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
        progressText: Math.min(r1.crownHits, CROWN_HITS_REQUIRED) + "/" + CROWN_HITS_REQUIRED,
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
      if (r1.crownHits >= CROWN_HITS_REQUIRED) {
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
          sv: "KRONTRÄFF! (" + r1.crownHits + "/" + CROWN_HITS_REQUIRED + ")",
          en: "CROWN HIT! (" + r1.crownHits + "/" + CROWN_HITS_REQUIRED + ")",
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
    r1.crownHits = CROWN_HITS_REQUIRED;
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
    new THREE.Vector3(0, 8.5, 12.5),
    new THREE.Vector3(3, 9.5, -22),
    new THREE.Vector3(4, 18.5, -43),
    new THREE.Vector3(8, 17.5, -59),
    new THREE.Vector3(-4, 13.0, -74),
    new THREE.Vector3(-17, 13.5, -86),
    new THREE.Vector3(-24, 13.45, -92.5),
  ],
  false,
  "centripetal",
);

const TRAVEL_CURVE_1_TO_2 = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(-24, 13.45, -92.5),
    new THREE.Vector3(-23, 15.0, -124),
    new THREE.Vector3(-20, 17.5, -150),
    new THREE.Vector3(-13, 19.5, -172),
    new THREE.Vector3(2, 22.0, -195),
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
  let look = ahead.clone().lerp(destLook, Math.max(0, (u - 0.55) / 0.45));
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