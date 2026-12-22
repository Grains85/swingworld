import { t } from "../i18n/index";
import { localizeGame, localizeGroup } from "../i18n/catalog";
import { DEFAULT_BACKGROUND } from "./world";
import type { Catalog, GameDef, GroupDef, MenuChoice, MenuView } from "./types";

export type PresentState = {
  catalog: Catalog;
  virtual: Record<string, GroupDef>;
};

export function createPresentState(catalog: Catalog): PresentState {
  return { catalog, virtual: {} };
}

export function getGroup(state: PresentState, id: string): GroupDef | undefined {
  return state.virtual[id] ?? state.catalog.groups[id];
}

export function visibleChildren(state: PresentState, group: GroupDef): string[] {
  return group.children.filter((id) => {
    const childGroup = getGroup(state, id);
    if (childGroup) return visibleChildren(state, childGroup).length > 0;
    return Boolean(state.catalog.games[id]);
  });
}

export function presentGroup(state: PresentState, groupId: string): MenuView {
  const group = getGroup(state, groupId);
  if (!group) throw new Error(`Okänd menygrupp: ${groupId}`);
  const children = visibleChildren(state, group);
  const choices = choicesFor(state, children);
  const localized = localizeGroup(group);
  return {
    groupId: group.id,
    name: localized.name,
    tagline: localized.tagline,
    background: group.background || DEFAULT_BACKGROUND,
    blink: group.blink,
    choices,
    left: choices[0] ?? backChoice(),
    right: choices[choices.length - 1] ?? backChoice(),
    isRoot: group.id === state.catalog.root,
  };
}

function choicesFor(state: PresentState, children: string[]): MenuChoice[] {
  if (children.length === 0) return [backChoice()];
  return children.map((id) => toChoice(state, id));
}

function countGamesInGroup(state: PresentState, group: GroupDef, seen = new Set<string>()): number {
  for (const id of visibleChildren(state, group)) {
    const childGroup = getGroup(state, id);
    if (childGroup) {
      countGamesInGroup(state, childGroup, seen);
    } else if (state.catalog.games[id]?.status === "active") {
      seen.add(id);
    }
  }
  return seen.size;
}

function toChoice(state: PresentState, id: string): MenuChoice {
  const group = getGroup(state, id);
  if (group) {
    const localized = localizeGroup(group);
    return {
      id,
      name: localized.name,
      tagline: localized.tagline,
      kind: "group",
      preview: previewForGroup(state, group),
      gameCount: countGamesInGroup(state, group),
    };
  }
  const game = state.catalog.games[id];
  if (!game) throw new Error(`Saknat menyval: ${id}`);
  return gameChoice(game);
}

function gameChoice(game: GameDef): MenuChoice {
  const localized = localizeGame(game);
  return {
    id: game.id,
    name: localized.name,
    tagline: localized.tagline,
    kind: "game",
    preview: game.preview || DEFAULT_BACKGROUND,
    status: game.status,
    wide: localized.name.length >= 12,
  };
}

function previewForGroup(state: PresentState, group: GroupDef): string {
  if (group.background) return group.background;
  const first = visibleChildren(state, group)[0];
  if (!first) return DEFAULT_BACKGROUND;
  const childGroup = getGroup(state, first);
  if (childGroup) return previewForGroup(state, childGroup);
  return state.catalog.games[first]?.preview || DEFAULT_BACKGROUND;
}

function backChoice(): MenuChoice {
  return {
    id: "back",
    name: t("common.back"),
    kind: "back",
    preview: DEFAULT_BACKGROUND,
  };
}

export function reachableActiveGames(state: PresentState): string[] {
  const found = new Set<string>();
  const walk = (id: string): void => {
    const game = state.catalog.games[id];
    if (game) {
      if (game.status === "active") {
        found.add(game.id);
        if (game.subgames) for (const sub of game.subgames) walk(sub);
      }
      return;
    }
    const group = getGroup(state, id);
    if (!group) return;
    const view = presentGroup(state, group.id);
    for (const choice of view.choices) {
      if (choice.kind === "back") continue;
      walk(choice.id);
    }
  };
  walk(state.catalog.root);
  return [...found];
}
