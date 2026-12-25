export type GameStatus = "active" | "planned";

export type PlayableModeId =
  | "pony"
  | "knattecupen"
  | "runt-hagen"
  | "hopptavling"
  | "galopplopp"
  | "guldapplejakt"
  | "ponnyspa"
  | "train"
  | "robotfaltet"
  | "hyper-rail"
  | "zombietaget"
  | "garden-3d"
  | "garden-board"
  | "tradgardskriget"
  | "lost-temple"
  | "blocks"
  | "bowling"
  | "football"
  | "bandy"
  | "hockey"
  | "dust2-awp"
  | "duck-hunt"
  | "bubble-shooter"
  | "dart"
  | "bullseye"
  | "tre-i-rad"
  | "magic-golf"
  | "dino-safari"
  | "pirate-island"
  | "space-hop"
  | "candy-land"
  | "minecraft-golf"
  | "pvz-golf"
  | "giant-garden"
  | "horse-golf"
  | "robot-golf"
  | "autumn-ridge"
  | "pebble-beach"
  | "st-andrews"
  | "galekin-minecraft"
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
