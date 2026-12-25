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
      tagline: "Välj bland 10 levande 18-hålsbanor i GSPro-stil — Robotfabriken, Blockvärlden, Zombieträdgården, Hästgården & 5 sagobanor!",
      background: "/menu/adventure.jpg",
      children: ["autumn-ridge", "pebble-beach", "st-andrews", "galekin-minecraft", "magic-golf", "robot-golf", "minecraft-golf", "pvz-golf", "giant-garden", "horse-golf", "dino-safari", "pirate-island", "space-hop", "candy-land", "driving-range"],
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
      name: "Sport",
      tagline: "Fotboll, bandy, ishockey, bowling, dart, Duck Hunt och Bubble Shooter — sju spel, samma klubba",
      background: "/menu/arena.jpg",
      children: ["football", "bandy", "hockey", "bowling", "dart", "bullseye", "tre-i-rad", "duck-hunt", "bubble-shooter"],
    },
    "garden-modes": {
      id: "garden-modes",
      name: "Trädgårdskriget",
      tagline: "Välj mellan action, klassiskt 3D-försvar och brädspel",
      background: "/assets/menu/tradgardskriget.webp",
      children: ["tradgardskriget", "garden-3d", "garden-board"],
    },
    "robot-zombie": {
      id: "robot-zombie",
      name: "Robotar & Zombies",
      tagline: "Besegra jättebossarna, stoppa robottåget, rensa slagfältet och försvara trädgården mot zombies",
      background: "/menu/adventure.jpg",
      children: ["boss-battle", "hyper-rail", "train", "robotfaltet", "zombietaget", "garden-modes", "lost-temple", "dust2-awp"],
    },
  },
};

export const DEFAULT_BACKGROUND = "/menu/default.jpg";
