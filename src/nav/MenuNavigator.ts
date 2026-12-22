import { createPresentState, presentGroup, type PresentState } from "../catalog/present";
import type { Catalog, GameDef, MenuChoice, MenuView } from "../catalog/types";
import { assertCatalog } from "../catalog/validate";

export type MenuPick =
  | { type: "stay"; view: MenuView; hint: string }
  | { type: "move"; view: MenuView; side: "left" | "right"; index?: number }
  | { type: "game"; game: GameDef; side: "left" | "right"; index?: number }
  | { type: "preview"; game: GameDef; side: "left" | "right"; view: MenuView; index?: number }
  | { type: "back"; view: MenuView }
  | { type: "ignore"; hint: string };

import { L } from "../i18n/index";

const rootStraight = () =>
  L("Sikta på ett kort eller klicka för att välja", "Aim at a card or click to choose");
const subStraight = () =>
  L("Sikta på ett kort · Slå rakt igen eller klicka Tillbaka", "Aim at a card · Hit straight again or click Back");
const unknownDir = () =>
  L("Kunde inte läsa riktningen. Slå igen", "Could not read direction. Swing again");

export class MenuNavigator {
  readonly state: PresentState;
  private history: string[] = [];
  private currentId: string;
  private straightCount = 0;
  private preview: GameDef | null = null;

  constructor(catalog: Catalog) {
    assertCatalog(catalog);
    this.state = createPresentState(catalog);
    this.currentId = catalog.root;
  }

  reset(): void {
    this.history = [];
    this.currentId = this.state.catalog.root;
    this.straightCount = 0;
    this.preview = null;
  }

  view(): MenuView {
    return presentGroup(this.state, this.currentId);
  }

  currentGamePreview(): GameDef | null {
    return this.preview;
  }

  isRoot(): boolean {
    return this.currentId === this.state.catalog.root && this.history.length === 0;
  }

  onUnknown(): MenuPick {
    return { type: "ignore", hint: unknownDir() };
  }

  onStraight(): MenuPick {
    if (this.preview) {
      this.preview = null;
      this.straightCount = 0;
      return { type: "back", view: this.view() };
    }
    if (this.isRoot()) {
      this.straightCount = 0;
      return { type: "stay", view: this.view(), hint: rootStraight() };
    }
    this.straightCount += 1;
    if (this.straightCount >= 2) {
      this.straightCount = 0;
      return this.goBack();
    }
    return { type: "stay", view: this.view(), hint: subStraight() };
  }

  onSide(side: "left" | "right"): MenuPick {
    this.straightCount = 0;
    if (this.preview) {
      this.preview = null;
      return { type: "back", view: this.view() };
    }
    const view = this.view();
    const index = side === "left" ? 0 : Math.max(0, view.choices.length - 1);
    const choice = view.choices[index] ?? (side === "left" ? view.left : view.right);
    return this.activate(choice, side, index);
  }

  onChoice(index: number): MenuPick {
    this.straightCount = 0;
    if (this.preview) {
      this.preview = null;
      return { type: "back", view: this.view() };
    }
    const view = this.view();
    const clamped = Math.max(0, Math.min(view.choices.length - 1, Math.floor(index)));
    const choice = view.choices[clamped];
    if (!choice) return { type: "ignore", hint: unknownDir() };
    const side: "left" | "right" = clamped < view.choices.length / 2 ? "left" : "right";
    return this.activate(choice, side, clamped);
  }

  onChoiceId(id: string): MenuPick {
    const view = this.view();
    const idx = view.choices.findIndex((c) => c.id === id);
    if (idx < 0) return { type: "ignore", hint: unknownDir() };
    return this.onChoice(idx);
  }

  goBack(): MenuPick {
    this.straightCount = 0;
    this.preview = null;
    const previous = this.history.pop();
    if (!previous) {
      return { type: "stay", view: this.view(), hint: rootStraight() };
    }
    this.currentId = previous;
    return { type: "back", view: this.view() };
  }

  openPreview(game: GameDef): void {
    this.preview = game;
    this.straightCount = 0;
  }

  closePreview(): MenuView {
    this.preview = null;
    this.straightCount = 0;
    return this.view();
  }

  private activate(choice: MenuChoice, side: "left" | "right", index: number): MenuPick {
    if (choice.kind === "back") return this.goBack();
    if (choice.kind === "group") {
      this.history.push(this.currentId);
      this.currentId = choice.id;
      this.straightCount = 0;
      return { type: "move", view: this.view(), side, index };
    }
    const game = this.state.catalog.games[choice.id];
    if (!game) return { type: "ignore", hint: unknownDir() };
    if (game.status === "planned") {
      this.openPreview(game);
      return { type: "preview", game, side, view: this.view(), index };
    }
    return { type: "game", game, side, index };
  }
}
