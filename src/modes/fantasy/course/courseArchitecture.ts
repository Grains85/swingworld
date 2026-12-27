// ============================================================================
// Swingworld 100-Course Architecture & Hole-Uniqueness Rulebook
//
// Reusable, data-driven architectural primitives so any course (up to 100+
// distinct courses) can give every single hole an unmistakable identity,
// visual story, and strategic character — driving both TypeScript terrain /
// tree planning and Unreal HQ rendering (granite ledges, golden fescue
// vistas, mirror lakes with reed shorelines, distant mountain ranges, and
// Nordic timber-and-glass clubhouse lodges) from one generic spec.
// ============================================================================

import type { CourseThemeId, GolfHoleSpec } from "./courseTypes";

export type LandscapeZone =
  | "open-meadow"
  | "granite-ridge"
  | "mirror-lake"
  | "forest-valley"
  | "resort-parkland"
  | "coastal-cliff"
  | "heathland"
  | "alpine-bowl";

export type ElevationStory =
  | "ridge-drop"
  | "amphitheater-climb"
  | "valley-bowl"
  | "rolling-crest"
  | "lakeside-level"
  | "terraced-step";

export type SignatureFeature =
  | "granite-outcrops"
  | "clubhouse-lodge"
  | "peninsula-water"
  | "twin-ponds"
  | "stone-wall-tee"
  | "hero-sentinel-tree"
  | "terraced-tees"
  | "creek-bridge"
  | "split-rail-fence"
  | "rocky-creek-ravine"
  | "forested-autumn-mountain"
  | "wildflower-fescue-bank"
  | "boulder-hillside"
  | "estate-stone-wall"
  | "green-terrace-wall"
  | "flagstone-walkway"
  | "timber-boardwalk";

export type BunkerStyle =
  | "sculpted-white"
  | "pot-revetted"
  | "natural-waste"
  | "parkland-soft";

export type WaterShorelineStyle =
  | "reed-stakes"
  | "rock-ledge"
  | "timber-bulkhead"
  | "natural-bank";

export type ClubhousePlacement = "left" | "right" | "behind-green";

export type HoleArchitectureSpec = {
  /** Macro landscape zone giving the hole its visual biome & sightline character. */
  zone: LandscapeZone;
  /** Vertical narrative from tee to green (drop, climb, bowl, crest, terraced). */
  elevationStory: ElevationStory;
  /** 0 = tight framed corridor, 1 = wide panoramic open vista. */
  openness: number;
  /** 0 = no exposed bedrock, 1 = dramatic 10-25 m craggy granite cliff outcrops. */
  rockOutcropDensity: number;
  /** 0 = lush emerald parkland rough, 1 = sweeping golden-tan fescue hillsides. */
  fescueProminence: number;
  /** Visual & shaping style of bunkers. */
  bunkerStyle: BunkerStyle;
  /** How water perimeters are dressed (reeds + red stakes, rock ledge, etc.). */
  waterShoreline: WaterShorelineStyle;
  /** Unmistakable set-piece landmarks that make this hole memorable. */
  signatureFeatures: SignatureFeature[];
  /** Where to perch the Nordic clubhouse lodge when "clubhouse-lodge" is active. */
  clubhouseSide?: ClubhousePlacement;
  /** 0 = enclosed tree horizon, 1 = towering hazy blue-grey distant mountain peaks. */
  mountainBackdrop: number;
  /** 0 = muted evergreen, 1 = vivid crimson/gold autumn accent foliage. */
  autumnAccent: number;
};

export type DoglegDirection = "straight" | "left" | "right";

/** Determine primary dogleg direction of a hole from its centerline waypoints. */
export function primaryDoglegOf(hole: GolfHoleSpec): DoglegDirection {
  if (hole.par === 3 || hole.waypoints.length < 3) return "straight";
  const [tx, tz] = hole.teePos;
  const [gx, gz] = hole.greenPos;
  const dx = gx - tx;
  const dz = gz - tz;
  const len = Math.hypot(dx, dz) || 1;
  // Right-hand perpendicular of tee->green vector in game axes (x right, -z ahead)
  const rx = -dz / len;
  const rz = dx / len;
  let maxSigned = 0;
  for (let i = 1; i < hole.waypoints.length - 1; i++) {
    const [wx, wz] = hole.waypoints[i];
    const signed = (wx - tx) * rx + (wz - tz) * rz;
    if (Math.abs(signed) > Math.abs(maxSigned)) maxSigned = signed;
  }
  if (Math.abs(maxSigned) < 10) return "straight";
  // If midpoint bends to +right, tee->mid goes right then turns left toward green (dogleg left)
  return maxSigned > 0 ? "left" : "right";
}

/** Fallback architecture inferred for legacy courses without explicit per-hole arch. */
export function inferHoleArchitecture(hole: GolfHoleSpec, theme: CourseThemeId | string): HoleArchitectureSpec {
  if (hole.arch) return hole.arch;
  if (theme === "cliff-coast") {
    return {
      zone: "coastal-cliff",
      elevationStory: hole.teeElevation - hole.greenElevation > 4 ? "ridge-drop" : "rolling-crest",
      openness: 0.78,
      rockOutcropDensity: 0.65,
      fescueProminence: 0.55,
      bunkerStyle: "pot-revetted",
      waterShoreline: "rock-ledge",
      signatureFeatures: ["granite-outcrops"],
      mountainBackdrop: 0.35,
      autumnAccent: 0.15,
    };
  }
  if (theme === "old-heath") {
    return {
      zone: "heathland",
      elevationStory: "rolling-crest",
      openness: 0.88,
      rockOutcropDensity: 0.15,
      fescueProminence: 0.82,
      bunkerStyle: "pot-revetted",
      waterShoreline: "natural-bank",
      signatureFeatures: [],
      mountainBackdrop: 0.4,
      autumnAccent: 0.3,
    };
  }
  if (theme === "dino-safari") {
    return {
      zone: "granite-ridge",
      elevationStory: hole.teeElevation - hole.greenElevation > 4 ? "ridge-drop" : "valley-bowl",
      openness: 0.62,
      rockOutcropDensity: 0.85,
      fescueProminence: 0.25,
      bunkerStyle: "natural-waste",
      waterShoreline: "rock-ledge",
      signatureFeatures: ["granite-outcrops", "rocky-creek-ravine"],
      mountainBackdrop: 1.0,
      autumnAccent: 0.0,
    };
  }
  if (theme === "pirate-island") {
    return {
      zone: "coastal-cliff",
      elevationStory: hole.teeElevation - hole.greenElevation > 4 ? "ridge-drop" : "rolling-crest",
      openness: 0.85,
      rockOutcropDensity: 0.78,
      fescueProminence: 0.32,
      bunkerStyle: "sculpted-white",
      waterShoreline: "rock-ledge",
      signatureFeatures: ["granite-outcrops"],
      mountainBackdrop: 0.9,
      autumnAccent: 0.0,
    };
  }
  if (theme === "magic-golf") {
    return {
      zone: "alpine-bowl",
      elevationStory: hole.teeElevation - hole.greenElevation > 4 ? "ridge-drop" : "amphitheater-climb",
      openness: 0.72,
      rockOutcropDensity: 0.82,
      fescueProminence: 0.28,
      bunkerStyle: "sculpted-white",
      waterShoreline: "rock-ledge",
      signatureFeatures: ["granite-outcrops", "creek-bridge"],
      mountainBackdrop: 1.0,
      autumnAccent: 0.0,
    };
  }
  return {
    zone: hole.waterHazards.length > 0 ? "mirror-lake" : "resort-parkland",
    elevationStory:
      hole.teeElevation - hole.greenElevation > 4
        ? "ridge-drop"
        : hole.greenElevation - hole.teeElevation > 3
          ? "amphitheater-climb"
          : "valley-bowl",
    openness: 0.45,
    rockOutcropDensity: 0.25,
    fescueProminence: 0.5,
    bunkerStyle: "sculpted-white",
    waterShoreline: "reed-stakes",
    signatureFeatures: [],
    mountainBackdrop: 0.55,
    autumnAccent: theme === "autumn-ridge" ? 0.78 : 0.2,
  };
}

export type ArchitectureValidationResult = {
  ok: boolean;
  errors: string[];
  summary: {
    holeCount: number;
    distinctZones: LandscapeZone[];
    distinctElevationStories: ElevationStory[];
    distinctFeatures: SignatureFeature[];
    openVistaHoles: number;
    framedHoles: number;
    clubhouseHoles: number[];
    graniteHoles: number[];
    waterHoles: number[];
    crossWaterHoles: number[];
    bridgeHoles: number[];
    strategicTreeHoles: number[];
    sharpDoglegHoles: number[];
    elevatedDropHoles: number[];
    uphillClimbHoles: number[];
    undulatingHoles: number;
    avgHillAmplitude: number;
  };
};

const inUnitRange = (v: number): boolean => Number.isFinite(v) && v >= 0 && v <= 1;

/**
 * Validate an 18-hole (or 9-hole) course against the Swingworld 100-Course
 * Hole-Uniqueness & Architectural Craft Rulebook.
 */
export function validateCourseArchitecture(
  courseId: string,
  holes: readonly GolfHoleSpec[],
  options?: { enforceAdventure?: boolean },
): ArchitectureValidationResult {
  const errors: string[] = [];
  const zones = new Set<LandscapeZone>();
  const stories = new Set<ElevationStory>();
  const features = new Set<SignatureFeature>();
  let openVistaHoles = 0;
  let framedHoles = 0;
  const clubhouseHoles: number[] = [];
  const graniteHoles: number[] = [];
  const waterHoles: number[] = [];
  const crossWaterHoles: number[] = [];
  const bridgeHoles: number[] = [];
  const strategicTreeHoles: number[] = [];
  const sharpDoglegHoles: number[] = [];
  const elevatedDropHoles: number[] = [];
  const uphillClimbHoles: number[] = [];
  let undulatingHoles = 0;
  let hillSum = 0;

  if (holes.length < 9) {
    errors.push(`${courseId}: expected at least 9 holes, got ${holes.length}`);
  }

  let prevZone: LandscapeZone | null = null;
  let prevStory: ElevationStory | null = null;
  let prevDogleg: DoglegDirection | null = null;
  let doglegStreak = 0;

  for (const h of holes) {
    const tag = `${courseId} H${h.holeNumber}`;
    const a = h.arch;
    if (!a) {
      errors.push(`${tag}: missing explicit arch (HoleArchitectureSpec)`);
      continue;
    }

    // 1. Scalar bounds
    for (const [k, v] of [
      ["openness", a.openness],
      ["rockOutcropDensity", a.rockOutcropDensity],
      ["fescueProminence", a.fescueProminence],
      ["mountainBackdrop", a.mountainBackdrop],
      ["autumnAccent", a.autumnAccent],
    ] as const) {
      if (!inUnitRange(v)) errors.push(`${tag}: ${k}=${v} out of [0, 1]`);
    }

    zones.add(a.zone);
    stories.add(a.elevationStory);
    for (const f of a.signatureFeatures) features.add(f);
    if (a.openness >= 0.65) openVistaHoles++;
    if (a.openness <= 0.45) framedHoles++;
    if (a.signatureFeatures.includes("clubhouse-lodge")) {
      clubhouseHoles.push(h.holeNumber);
      if (!a.clubhouseSide) errors.push(`${tag}: clubhouse-lodge requires clubhouseSide`);
    }
    if (a.signatureFeatures.includes("granite-outcrops")) {
      graniteHoles.push(h.holeNumber);
      if (a.rockOutcropDensity < 0.45) {
        errors.push(`${tag}: granite-outcrops requires rockOutcropDensity >= 0.45 (got ${a.rockOutcropDensity})`);
      }
    }
    if (h.waterHazards.length > 0) waterHoles.push(h.holeNumber);
    if (h.hasBridge) bridgeHoles.push(h.holeNumber);
    if (h.strategicTrees && h.strategicTrees.length > 0) {
      strategicTreeHoles.push(h.holeNumber);
      const [tx, tz] = h.teePos;
      for (const st of h.strategicTrees) {
        if (Math.hypot(st.x - tx, st.z - tz) < 40) {
          errors.push(tag + ": strategicTree within 40 m of tee");
        }
      }
    }
    let crossesWater = false;
    for (const w of h.waterHazards) {
      for (let i = 0; i < h.waypoints.length - 1; i++) {
        const [ax, az] = h.waypoints[i];
        const [bx, bz] = h.waypoints[i + 1];
        const vx = bx - ax, vz = bz - az;
        const u = Math.max(0.05, Math.min(0.95, ((w.x - ax) * vx + (w.z - az) * vz) / (vx * vx + vz * vz || 1)));
        if (Math.hypot(w.x - (ax + vx * u), w.z - (az + vz * u)) < Math.min(w.rx, w.rz) + 8) crossesWater = true;
      }
    }
    if (crossesWater) crossWaterHoles.push(h.holeNumber);
    {
      const [tx, tz] = h.teePos, [gx, gz] = h.greenPos;
      const dx = gx - tx, dz = gz - tz, len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len, rz = dx / len;
      let maxBend = 0;
      for (let i = 1; i < h.waypoints.length - 1; i++) {
        maxBend = Math.max(maxBend, Math.abs((h.waypoints[i][0] - tx) * rx + (h.waypoints[i][1] - tz) * rz));
      }
      if (maxBend >= 25) sharpDoglegHoles.push(h.holeNumber);
    }
    if (h.teeElevation - h.greenElevation >= 7.0) elevatedDropHoles.push(h.holeNumber);
    if (h.greenElevation - h.teeElevation >= 5.5) uphillClimbHoles.push(h.holeNumber);
    const hillAmp = Number.isFinite(h.hillAmplitude) ? h.hillAmplitude : 0;
    hillSum += hillAmp;
    if (hillAmp >= 4.0 || (h.mounds && h.mounds.length > 0)) undulatingHoles++;
    if (
      (a.signatureFeatures.includes("peninsula-water") || a.signatureFeatures.includes("twin-ponds")) &&
      h.waterHazards.length === 0
    ) {
      errors.push(`${tag}: water signature feature requires at least 1 waterHazard`);
    }

    // 2. Consecutive hole uniqueness
    const dog = primaryDoglegOf(h);
    if (prevZone !== null && prevStory !== null) {
      if (a.zone === prevZone && a.elevationStory === prevStory) {
        errors.push(`${tag}: consecutive duplicate (zone=${a.zone}, elevationStory=${a.elevationStory}) with H${h.holeNumber - 1}`);
      }
      if (a.zone === prevZone && dog !== "straight" && dog === prevDogleg) {
        errors.push(`${tag}: consecutive duplicate (zone=${a.zone}, dogleg=${dog}) with H${h.holeNumber - 1}`);
      }
    }

    // 3. Never 3 identical non-straight doglegs in a row
    if (dog !== "straight" && dog === prevDogleg) {
      doglegStreak++;
      if (doglegStreak >= 3) {
        errors.push(`${tag}: 3 consecutive ${dog} doglegs ending at H${h.holeNumber}`);
      }
    } else {
      doglegStreak = dog === "straight" ? 0 : 1;
    }

    prevZone = a.zone;
    prevStory = a.elevationStory;
    prevDogleg = dog;
  }

  // 4. Course-wide diversity rules (for 18-hole championship courses)
  if (holes.length >= 18) {
    if (zones.size < 4) {
      errors.push(`${courseId}: must span at least 4 distinct LandscapeZones (got ${zones.size}: ${[...zones].join(", ")})`);
    }
    if (stories.size < 4) {
      errors.push(`${courseId}: must include at least 4 distinct ElevationStories (got ${stories.size})`);
    }
    if (openVistaHoles < 3) {
      errors.push(`${courseId}: needs at least 3 open-vista holes with openness >= 0.65 (got ${openVistaHoles})`);
    }
    if (framedHoles < 3) {
      errors.push(`${courseId}: needs at least 3 framed/dramatic holes with openness <= 0.45 (got ${framedHoles})`);
    }
    const avgHill = holes.length > 0 ? hillSum / holes.length : 0;
    if (elevatedDropHoles.length < 3) {
      errors.push(`${courseId}: needs at least 3 elevated tee-drop holes (teeElevation - greenElevation >= 7.0m, got ${elevatedDropHoles.length})`);
    }
    if (uphillClimbHoles.length < 3) {
      errors.push(`${courseId}: needs at least 3 uphill climb/amphitheater holes (greenElevation - teeElevation >= 5.5m, got ${uphillClimbHoles.length})`);
    }
    if (avgHill < 4.2) {
      errors.push(`${courseId}: average hillAmplitude must be >= 4.2m to prevent pancake-flat courses (got ${avgHill.toFixed(2)}m)`);
    }
    if (undulatingHoles < 10) {
      errors.push(`${courseId}: needs at least 10 undulating holes with hillAmplitude >= 4.0m or explicit mounds (got ${undulatingHoles})`);
    }
    if (options?.enforceAdventure) {
      if (crossWaterHoles.length < 3) errors.push(courseId + ": needs >= 3 cross-water / water-carry holes (got " + crossWaterHoles.length + ")");
      if (bridgeHoles.length < 2) errors.push(courseId + ": needs >= 2 bridge holes (got " + bridgeHoles.length + ")");
      if (strategicTreeHoles.length < 3) errors.push(courseId + ": needs >= 3 strategic in-play hero tree holes (got " + strategicTreeHoles.length + ")");
      if (sharpDoglegHoles.length < 4) errors.push(courseId + ": needs >= 4 sharp dogleg holes (got " + sharpDoglegHoles.length + ")");
    }
    if (features.size < 6) {
      errors.push(`${courseId}: needs at least 6 distinct SignatureFeatures across the round (got ${features.size})`);
    }
    const hasFencing = features.has("split-rail-fence") || features.has("stone-wall-tee");
    const hasWaterFeature = features.has("peninsula-water") || features.has("twin-ponds") || features.has("creek-bridge");
    const hasRockFeature = features.has("rocky-creek-ravine") || features.has("boulder-hillside") || features.has("granite-outcrops");
    const hasMountainBackdrop = features.has("forested-autumn-mountain");
    if (!hasFencing) errors.push(`${courseId}: needs fencing/border storytelling (split-rail-fence or stone-wall-tee)`);
    if (!hasWaterFeature) errors.push(`${courseId}: needs water storytelling (peninsula-water, twin-ponds, or creek-bridge)`);
    if (!hasRockFeature) errors.push(`${courseId}: needs rocky terrain storytelling (rocky-creek-ravine, boulder-hillside, or granite-outcrops)`);
    if (courseId === "autumn-ridge" && !hasMountainBackdrop) errors.push(`${courseId}: needs forested-autumn-mountain backdrop on at least one signature hole`);
    if (clubhouseHoles.length > 4) {
      errors.push(`${courseId}: clubhouse-lodge spammed on ${clubhouseHoles.length} holes (keep to turn/finish holes <= 4)`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      holeCount: holes.length,
      distinctZones: [...zones],
      distinctElevationStories: [...stories],
      distinctFeatures: [...features],
      openVistaHoles,
      framedHoles,
      clubhouseHoles,
      graniteHoles,
      waterHoles,
      crossWaterHoles,
      bridgeHoles,
      strategicTreeHoles,
      sharpDoglegHoles,
      elevatedDropHoles,
      uphillClimbHoles,
      undulatingHoles,
      avgHillAmplitude: holes.length > 0 ? Number((hillSum / holes.length).toFixed(2)) : 0,
    },
  };
}
