export type GameStatus = "active" | "planned";

export type PlayableModeId =
  | "pony"
  | "knattecupen"
  | "runt-hagen"
  | "hopptavling"
  | "galopplopp"
  | "guldapplejakt"
  | "ponnyspa"
  | "horse-day"
  | "horse-walk"
  | "train"
  | "robotfaltet"
  | "zombietaget"
  | "garden-3d"
  | "garden-adventure"
  | "tradgardskriget"
  | "crystal-front"
  | "blocks" | "blockkaos-story" | "blockkaos-bomb" | "blockkaos-range"
  | "bowling"
  | "goal-shots"
  | "football"
  | "bandy"
  | "hockey"
  | "desert-marksman"
  | "duck-pond"
  | "bubble-shooter"
  | "mini-golf"
  | "dart"
  | "bullseye"
  | "wind-gate"
  | "magic-golf"
  | "dino-safari"
  | "pirate-island"
  | "space-hop"
  | "candy-land"
  | "block-valley"
  | "zombie-garden"
  | "giant-garden"
  | "horse-golf"
  | "robot-golf"
  | "autumn-ridge"
  | "cliff-coast"
  | "old-heath"
  | "block-kingdom"
  | "driving-range"
  | "boss-battle";

export type GameDef = {
  id: string;
  name: string;
  tagline?: string;
  group: string;
  status: GameStatus;
  preview: string;
  mode?: PlayableModeId;
  subgames?: string[];
};

export type GroupDef = {
  id: string;
  name: string;
  tagline?: string;
  background: string;
  blink?: string;
  children: string[];
};

export type Catalog = {
  root: string;
  groups: Record<string, GroupDef>;
  games: Record<string, GameDef>;
};

export type ChoiceKind = "group" | "game" | "back";

export type MenuChoice = {
  id: string;
  name: string;
  tagline?: string;
  kind: ChoiceKind;
  preview: string;
  status?: GameStatus;
  wide?: boolean;
  gameCount?: number;
};

export type MenuView = {
  groupId: string;
  name: string;
  tagline?: string;
  background: string;
  blink?: string;
  choices: MenuChoice[];
  left: MenuChoice;
  right: MenuChoice;
  isRoot: boolean;
};
