import { GAMES } from "./games";
import type { Catalog } from "./types";

export const WORLD_CATALOG: Catalog = {
  root: "world",
  games: GAMES,
  groups: {
    world: {
      id: "world",
      name: "Swingworld",
      tagline: "Välj ditt äventyr — klicka på ett kort eller slå golfbollen rakt mot det",
      background: "/menu/world.jpg",
      blink: "/menu/world-blink.jpg",
      children: ["fantasy-golf", "pony-world", "sports", "blocks", "robot-zombie"],
    },
    "fantasy-golf": {
      id: "fantasy-golf",
      name: "Golf",
      tagline: "Välj en bana och slå ut",
      background: "/menu/adventure.jpg",
      children: ["autumn-ridge", "cliff-coast", "old-heath", "block-kingdom", "magic-golf", "robot-golf", "block-valley", "zombie-garden", "giant-garden", "horse-golf", "dino-safari", "pirate-island", "space-hop", "candy-land", "driving-range"],
    },
    "pony-world": {
      id: "pony-world",
      name: "Häst",
      tagline: "Mysiga och fartfyllda ponnyspel — från hopptävling till ponnyspa",
      background: "/menu/adventure.jpg",
      blink: "/menu/adventure-blink.jpg",
      children: [
        "horse-walk",
        "pony",
        "runt-hagen",
        "knattecupen",
        "hopptavling",
        "galopplopp",
        "guldapplejakt",
        "ponnyspa",
      ],
    },
    sports: {
      id: "sports",
      name: "Sport",
      tagline: "Straffar, strikes och bullseye — allt med golfklubban",
      background: "/menu/arena.jpg",
      children: ["goal-shots", "bowling", "dart", "bullseye", "duck-pond", "bubble-shooter", "mini-golf"],
    },
    blocks: {
      id: "blocks",
      name: "Blockkaos",
      tagline: "Välj ditt blockäventyr i Unreal HQ — Story, Bomb (500 TNT & 500 Mobs) eller 5 Voxel Ranges!",
      background: "/menu/arena.jpg",
      children: ["blockkaos-story", "blockkaos-bomb", "blockkaos-range"],
    },
    "robot-zombie": {
      id: "robot-zombie",
      name: "Robotar & Zombies",
      tagline: "Besegra jättebossarna, stoppa robottåget, rensa slagfältet och försvara trädgården mot zombies",
      background: "/menu/adventure.jpg",
      children: ["boss-battle", "train", "robotfaltet", "zombietaget", "tradgardskriget", "garden-3d", "garden-adventure", "crystal-front", "desert-marksman"],
    },
  },
};

export const DEFAULT_BACKGROUND = "/menu/default.jpg";
