import type { GameDef, GroupDef } from "../catalog/types";
import { getLocale, type Locale } from "./index";

type LocalizedMeta = {
  name: string;
  tagline?: string;
};

export const GROUP_EN: Record<string, LocalizedMeta> = {
  world: {
    name: "Swingworld",
    tagline: "Choose your adventure",
  },
  "fantasy-golf": {
    name: "Golf",
    tagline: "Pick a course and tee off",
  },
  "pony-world": {
    name: "Horses",
    tagline: "Cozy and fast-paced pony games — from show jumping to pony spa",
  },
  sports: {
    name: "Sports",
    tagline: "Penalties, strikes and bullseyes — all with a golf club",
  },
  blocks: {
    name: "Blockkaos",
    tagline: "Choose a block adventure — Story, Bomb or Range",
  },
  "robot-zombie": {
    name: "Robots & Zombies",
    tagline: "Beat the giant bosses, stop the robot train, clear the battlefield, and defend the garden from zombies",
  },
};

export const GAME_EN: Record<string, LocalizedMeta> = {
  pony: {
    name: "Pony Paddock",
    tagline: "Hit the ball out, feed your pony, and play freely in the sunny paddock",
  },
  "runt-hagen": {
    name: "Around the Farm",
    tagline: "Hit along the trail around the whole farm and collect golden stars",
  },
  knattecupen: {
    name: "Junior Cup",
    tagline: "Jump the obstacle course and clear all five fences in a row",
  },
  hopptavling: {
    name: "Show Jumping",
    tagline: "Time the height and swing your pony cleanly over the competition fences",
  },
  galopplopp: {
    name: "Gallop Race",
    tagline: "Full speed ahead! Hit fast shots and sprint first across the finish line",
  },
  guldapplejakt: {
    name: "Golden Apple Hunt",
    tagline: "Aim carefully and catch the shimmering golden apples in the paddock",
  },
  ponnyspa: {
    name: "Pony Spa",
    tagline: "Brush, shower, and pamper your favorite pony with bubbles",
  },
  "horse-day": {
    name: "Horse Day",
    tagline: "From paddock play to the finish line · six adventures with Sol",
  },
  "horse-walk": {
    name: "Horse Forest Walk",
    tagline: "Stroll a magical forest trail with your horse — munch berries, drink at the brook, and meet woodland animals",
  },
  "goal-shots": {
    name: "Goal Shots",
    tagline: "Football · Bandy · Hockey — score goals and switch sports live in-game",
  },
  football: {
    name: "Football",
    tagline: "Fire penalties past the keeper right into the top corner of the stadium",
  },
  bandy: {
    name: "Bandy",
    tagline: "Send the ball gliding across smooth ice toward the big red bandy goal",
  },
  hockey: {
    name: "Ice Hockey",
    tagline: "Pick the gaps past the goalie with blistering slapshots and board banks",
  },
  bowling: {
    name: "Bowling",
    tagline: "Jump ramps and curve past moving gates on ten lanes, or play classic bowling",
  },
  "blockkaos-story": {
    name: "Blockkaos Story",
    tagline: "Explore caves, cross bridges and face bosses in a world of blocks",
  },
  "blockkaos-bomb": {
    name: "Blockkaos Bomb",
    tagline: "Aim for the explosives and bring down the building",
  },
  "blockkaos-range": {
    name: "Blockkaos Range",
    tagline: "Practise your shots on five ranges, from Classic to Volcano Siege",
  },
  train: {
    name: "Robot Train",
    tagline: "A duel on the roof at 350 km/h — time slows at every station, and you get one swing at the target on the machine",
  },
  robotfaltet: {
    name: "Robot Field",
    tagline: "Thousands of robots and five shots — ice, fire, spikes and water. Send the ball straight through the swarm",
  },
  zombietaget: {
    name: "Zombie Field",
    tagline: "Wake the sleepy zombies out on the field for a dance party — hits in a row build a combo",
  },
  "garden-adventure": { name: "The Garden Adventure", tagline: "Travel through eight lands to the Dream Castle: free friends, blow up walls and run on after every shot" },
  "garden-3d": { name: "Garden Defence 3D", tagline: "Defend the lawn from waves of zombies and bosses from the tee" },
  tradgardskriget: {
    name: "Garden Battle",
    tagline: "Three paths up to the wall. Hit left, straight or right: the zombies take one step per swing",
  },
  "crystal-front": {
    name: "Crystal Front",
    tagline: "The crabs have taken the crystal crater — hold the bunkers in Survival, or roll out on an Expedition and empty nest after nest",
  },
  "wind-gate": {
    name: "Sky Islands",
    tagline: "18 holes on floating islands high above the clouds",
  },
  "magic-golf": {
    name: "Magical Adventure Golf",
    tagline: "18 fairy-tale golf holes with bouncy mushrooms, rainbow bridges, unicorns, dragon & treasure chests",
  },
  "dino-safari": {
    name: "Dino Safari",
    tagline: "18 Jurassic golf holes — feed Triceratops, hatch glowing dino eggs & reach T-Rex Volcano!",
  },
  "pirate-island": {
    name: "Pirate Island",
    tagline: "18 Caribbean coastal golf holes — water skips, rum barrel chains, Kraken & treasure!",
  },
  "space-hop": {
    name: "Space Hop",
    tagline: "18 low-gravity planetary golf holes — warp rings, asteroid pinball & hovering UFOs!",
  },
  "candy-land": {
    name: "Candy Land",
    tagline: "18 sweet championship golf holes with giant piñatas, peppermint ramps, gummy bumpers & candy showers!",
  },
  "block-valley": {
    name: "Block World",
    tagline: "18 crisp block holes — bouncy slime, dynamite, crystal tracks, villages & a star gate!",
  },
  "zombie-garden": {
    name: "Zombie Garden",
    tagline: "18 sunny back-garden holes — giant sunflowers, corn cannons, pumpkins & goofy zombies!",
  },
  "giant-garden": {
    name: "Giant Garden",
    tagline: "18 holes in a back garden where you are the size of an ant — grass as tall as trees, ladybirds, snails and a lawn sprinkler on the fairway",
  },
  "driving-range": {
    name: "Driving Range",
    tagline: "300 m sculpted practice range with 8 target greens, glowing 3D shot tracers, launch telemetry & dispersion chart!",
  },
  "boss-battle": {
    name: "Boss Battle",
    tagline: "Face 4 giant 3D bosses — smash glowing weak-spot zones across 3 escalating phases!",
  },
  "autumn-ridge": {
    name: "Autumn Ridge",
    tagline: "Photorealistic 18-hole championship course — mirror-reflective autumn lake, dense foliage hills & golden fescue!",
  },
  "cliff-coast": {
    name: "Clifftop Coast",
    tagline: "18 holes by the sea — nine of them out on the cliff edge (Par 72, 6,776 m)",
  },
  "old-heath": {
    name: "Sakura Valley",
    tagline: "Japanese spring valley in full cherry bloom — cypress groves, bamboo, mirror ponds, arched bridges & lavender (Par 72, 6,324 m)",
  },
  "block-kingdom": {
    name: "Block Kingdom",
    tagline: "18 holes through a whole kingdom of blocks — castle, towers, volcanoes, caves, villages & floating islands (Par 72) · Play in Block, Summer, Autumn or Cartoon style!",
  },
  "robot-golf": {
    name: "Robot Factory",
    tagline: "18 wacky robot holes — running robots that explode on hit, conveyor boosts & Robot Train Range mode!",
  },
  "horse-golf": {
    name: "Pony Meadow",
    tagline: "18 sunny Swedish horse-farm holes — trotting horses, red timber stables, riding hurdles & golden apples!",
  },
  "duck-pond": { name: "Duck Pond", tagline: "Launch homing missiles over the lake. Direct hits double your base score!" },
  "bubble-shooter": {
    name: "Bubble Shooter",
    tagline: "Hit the ball up the ramp and burst the glass balls on the night course — three of a colour pop, and everything hanging from them falls!",
  },
  "mini-golf": {
    name: "Mini Golf",
    tagline: "Nine holes with a windmill, a loop, a drawbridge, a lighthouse and a volcano — bring your putter, 1–4 players",
  },
  dart: {
    name: "Dart",
    tagline: "Competition dartboard in 501, 301, and free practice — razor-sharp precision on the big screen",
  },
  bullseye: {
    name: "Bullseye",
    tagline: "Your first shot sets the target out — then five balls to hit it again",
  },
  "desert-marksman": {
    name: "Desert Marksman",
    tagline: "Armored desert sentries hold the canyon outpost — strike their glowing cores behind arches, crates and tarps",
  },
};

export function localizeGroup(group: GroupDef, locale: Locale = getLocale()): LocalizedMeta {
  if (locale === "en") {
    const en = GROUP_EN[group.id];
    if (en) return en;
  }
  return { name: group.name, tagline: group.tagline };
}

export function localizeGame(game: GameDef, locale: Locale = getLocale()): LocalizedMeta {
  if (locale === "en") {
    const en = GAME_EN[game.id];
    if (en) return en;
  }
  return { name: game.name, tagline: game.tagline };
}
