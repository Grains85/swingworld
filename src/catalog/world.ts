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
      children: ["fantasy-golf", "pony-world", "sports", "bowling", "blocks", "robot-zombie", "dart"],
    },
    "fantasy-golf": {
      id: "fantasy-golf",
      name: "Golf",
      tagline: "Välj bland 10 levande 18-hålsbanor i GSPro-stil — Robotfabriken, Blockvärlden, Zombieträdgården, Hästgården & 5 sagobanor!",
      background: "/menu/adventure.jpg",
      children: ["autumn-ridge", "pebble-beach", "st-andrews", "galekin-minecraft", "magic-golf", "robot-golf", "minecraft-golf", "pvz-golf", "horse-golf", "dino-safari", "pirate-island", "space-hop", "candy-land", "driving-range"],
    },
    "pony-world": {
      id: "pony-world",
      name: "Häst & Ponny",
      tagline: "Sju mysiga och fartfyllda ponnyspel — från hopptävling till ponnyspa",
      background: "/menu/adventure.jpg",
      blink: "/menu/adventure-blink.jpg",
      children: [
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
      name: "Bollsport",
      tagline: "Fotboll, bandy och ishockey — sätt press på målvakten i arenan",
      background: "/menu/arena.jpg",
      children: ["football", "bandy", "hockey"],
    },
    "robot-zombie": {
      id: "robot-zombie",
      name: "Robotar & Zombies",
      tagline: "Besegra jättebossarna, stoppa robottåget, rensa slagfältet och försvara trädgården mot zombies",
      background: "/menu/adventure.jpg",
      children: ["boss-battle", "train", "robotfaltet", "zombietaget", "tradgardskriget", "lost-temple", "dust2-awp"],
    },
  },
};

export const DEFAULT_BACKGROUND = "/menu/default.jpg";
