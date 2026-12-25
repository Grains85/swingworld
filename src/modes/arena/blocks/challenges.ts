/**
 * The plan of Block Chaos: eight challenges in every world, played in this order and each open to
 * be jumped to from the book (challengeBook.ts). No two in a row are the same thing to do: a
 * building to bring down is followed by something to hit in the air, to fly through, to land on,
 * to catch as it drives past or to knock over. The last is always the world's boss.
 *
 * The plan only (no three.js, no DOM). The things themselves are in targets.ts.
 */
import { L } from "../../../i18n/index";
import type { LandmarkKind, StarPlan } from "./missions";
import type { WorldId } from "./worlds";

/** The challenges that are not a building: see targets.ts. */
export type TargetKind = "balloons" | "rings" | "bullseye" | "cart" | "domino" | "longshot";
export type IconKind = LandmarkKind | TargetKind;

export type Challenge =
  | { type: "smash"; kind: LandmarkKind }
  | { type: "boss" }
  | { type: "target"; kind: TargetKind; count: number };

const smash = (kind: LandmarkKind): Challenge => ({ type: "smash", kind });
const target = (kind: TargetKind, count = 1): Challenge => ({ type: "target", kind, count });
const BOSS: Challenge = { type: "boss" };

export const CHALLENGES_PER_WORLD = 8;

export const CHALLENGES: Record<WorldId, readonly Challenge[]> = {
  "gron-borg": [smash("arch"), target("balloons", 3), smash("windmill"), target("bullseye"), target("domino", 1), smash("castle"), target("cart", 2), BOSS],
  "oken-pyramider": [smash("arch"), target("rings", 2), smash("pyramid"), target("cart", 2), target("balloons", 4), smash("temple"), target("longshot"), BOSS],
  isrike: [smash("arch"), target("bullseye"), smash("tower"), target("rings", 3), target("domino", 2), smash("castle"), target("balloons", 4), BOSS],
  lavaborg: [smash("arch"), target("cart", 3), smash("obelisks"), target("longshot"), target("rings", 3), smash("castle"), target("balloons", 5), BOSS],
};

export function iconOf(challenge: Challenge): IconKind {
  return challenge.type === "boss" ? "boss" : challenge.kind;
}

export function bossName(worldId: WorldId): string {
  return worldId === "oken-pyramider"
    ? L("Jättekobran", "Giant Cobra")
    : worldId === "isrike"
      ? L("Ismammuten", "Ice Mammoth")
      : worldId === "lavaborg"
        ? L("Lavadraken", "Lava Dragon")
        : L("Stentrollet", "Stone Troll");
}

/** A challenge's name on its page of the book. */
export function challengeName(worldId: WorldId, challenge: Challenge): string {
  if (challenge.type === "boss") return bossName(worldId);
  switch (challenge.kind) {
    case "arch": return L("Porten", "The Gate");
    case "castle": return L("Borgen", "The Castle");
    case "pyramid": return L("Pyramiden", "The Pyramid");
    case "windmill": return L("Kvarnen", "The Mill");
    case "tower": return L("Tornet", "The Tower");
    case "temple": return L("Templet", "The Temple");
    case "obelisks": return L("Pelarna", "The Pillars");
    case "village": return L("Byn", "The Village");
    case "bridge": return L("Bron", "The Bridge");
    case "boss": return bossName(worldId);
    default: return targetName(challenge.kind);
  }
}

export function targetName(kind: TargetKind): string {
  switch (kind) {
    case "balloons": return L("Ballongerna", "The Balloons");
    case "rings": return L("Ringarna", "The Rings");
    case "bullseye": return L("Pricken", "The Bullseye");
    case "cart": return L("Guldvagnen", "The Gold Cart");
    case "domino": return L("Domino", "Dominoes");
    case "longshot": return L("Långa slaget", "The Long Shot");
  }
}

/** What to do, in as few words as it takes. */
export function targetTask(kind: TargetKind): string {
  switch (kind) {
    case "balloons": return L("Smäll alla ballonger!", "Pop all the balloons!");
    case "rings": return L("Slå bollen genom ringarna!", "Hit the ball through the rings!");
    case "bullseye": return L("Landa bollen på pricken!", "Land the ball on the bullseye!");
    case "cart": return L("Träffa vagnen när den kör förbi!", "Hit the cart as it drives past!");
    case "domino": return L("Välta alla brickor!", "Knock over all the dominoes!");
    case "longshot": return L("Slå bollen över linjen!", "Hit the ball past the line!");
  }
}

/** The one word over the name on the card. */
export function targetVerb(kind: TargetKind): string {
  switch (kind) {
    case "balloons": return L("Smäll", "Pop");
    case "rings": return L("Slå igenom", "Fly through");
    case "bullseye": return L("Landa på", "Land on");
    case "cart": return L("Träffa", "Hit");
    case "domino": return L("Välta", "Topple");
    case "longshot": return L("Slå långt", "Hit far");
  }
}

/** How far off the thing stands from the tee, in metres: where a child's ordinary swing and a grown-up's half swing reach. */
export function targetDistance(kind: TargetKind, kids: boolean): number {
  switch (kind) {
    case "balloons": return kids ? 24 : 38;
    case "rings": return kids ? 18 : 28;
    case "bullseye": return kids ? 42 : 60;
    case "cart": return kids ? 24 : 32;
    case "domino": return kids ? 22 : 34;
    case "longshot": return kids ? 38 : 85;
  }
}

/** Balls for three stars and for two. Rings stand in a line and can all be taken in one, so they count as one thing. */
export function targetPlan(kind: TargetKind, count: number, kids: boolean): StarPlan {
  const things = kind === "rings" || kind === "bullseye" || kind === "longshot" ? 1 : count;
  const three = things + (kids ? 2 : 1) + (kind === "cart" && !kids ? 1 : 0); // (a thing that moves takes a ball to learn)
  return { three, two: three + 2 };
}

/** Where in the world a challenge is looked for: a winding way out from the first tee, so that every one has land of its own. */
export function challengeAnchor(stage: number): { x: number; z: number } {
  if (stage <= 0) return { x: 0, z: 0 };
  return { x: Math.sin(stage * 1.9) * 75, z: -40 - stage * 52 };
}
