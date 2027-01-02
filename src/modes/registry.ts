import { L } from "../i18n/index";
import type { PlayableModeId } from "../catalog/types";
import { BlocksMode } from "./arena/BlocksMode";
import { BlockkaosTrilogyMode } from "./arena/blockkaos/BlockkaosTrilogyMode";
import { BowlingMode } from "./arena/BowlingMode";
import { GoalShotsMode } from "./arena/GoalShotsMode";
import { GallopRaceMode } from "./pony/GallopRaceMode";
import { GoldenAppleMode } from "./pony/GoldenAppleMode";
import { KnattecupenMode } from "./pony/KnattecupenMode";
import { PonyMode } from "./pony/PonyMode";
import { PonySpaMode } from "./pony/PonySpaMode";
import { HorseDayMode } from "./pony/HorseDayMode";
import { HorseForestWalkMode } from "./pony/HorseForestWalkMode";
import { RuntHagenMode } from "./pony/RuntHagenMode";
import { ShowJumpingMode } from "./pony/ShowJumpingMode";
import { CrystalFrontMode } from "./scifi/CrystalFrontMode";
import { GardenDefenceMode } from "./train/GardenDefenceMode";
import { GardenAdventureMode } from "./train/GardenAdventureMode";
import { GardenWarMode } from "./train/GardenWarMode";
import { TrainMode, type TrainStats } from "./train/TrainMode";
import { RailShooterMode } from "./train/RailShooterMode";
import { ZombieTrainMode } from "./train/ZombieTrainMode";
import { DuckPondMode } from "./arena/DuckPondMode";
import { BubbleShooterMode } from "./arena/BubbleShooterMode";
import { MiniGolfMode } from "./arena/MiniGolfMode";
import { DartMode } from "./dart/DartMode";
import { TargetGameMode } from "./arena/TargetGameMode";
import { MagicGolfMode } from "./fantasy/MagicGolfMode";
import { DinoSafariMode } from "./fantasy/DinoSafariMode";
import { PirateIslandMode } from "./fantasy/PirateIslandMode";
import { SpaceHopMode } from "./fantasy/SpaceHopMode";
import { CandyLandMode } from "./fantasy/CandyLandMode";
import { BlockValleyMode } from "./fantasy/BlockValleyMode";
import { ZombieGardenMode } from "./fantasy/ZombieGardenMode";
import { GiantGardenMode } from "./fantasy/GiantGardenMode";
import { HorseGolfMode } from "./fantasy/HorseGolfMode";
import { RobotGolfMode } from "./fantasy/RobotGolfMode";
import { AutumnRidgeMode } from "./fantasy/AutumnRidgeMode";
import { CliffCoastMode } from "./fantasy/CliffCoastMode";
import { OldHeathMode } from "./fantasy/OldHeathMode";
import { BlockKingdomMode } from "./fantasy/BlockKingdomMode";
import { DrivingRangeMode } from "./fantasy/DrivingRangeMode";
import { BossBattleMode } from "./fantasy/BossBattleMode";
import { DesertMarksmanMode } from "./shooter/DesertMarksmanMode";
import type { GameMode, ModeContext } from "./types";

export type ModeFactory = (ctx: ModeContext) => {
  mode: GameMode;
  theme: "pony" | "train" | "arena";
  usePonyStage?: boolean;
};

export const MODE_REGISTRY: Record<PlayableModeId, ModeFactory> = {
  pony: (ctx) => ({
    theme: "pony",
    usePonyStage: true,
    mode: new PonyMode(ctx.assets, ctx.audio, {
      setHint: (text) => ctx.setHint(text),
      showReward: (show) => ctx.onPonyReward(show),
      showPonySelect: (show) => ctx.onPonySelect(show),
      showFeed: (pony) => ctx.overlay.showPonyFeed?.(pony),
      showEat: (kind) => ctx.overlay.showPonyEat?.(kind),
      showPlay: (pony) => ctx.overlay.showPonyPlay?.(L("Slå ut bollen!", "Hit the ball out!"), pony),
      showPlayState: (state) => ctx.overlay.showPonyPlayState?.(state),
      reward: () => ctx.reward?.({ hit: true }),
    }),
  }),
  knattecupen: (ctx) => ({
    theme: "pony",
    mode: new KnattecupenMode(ctx.assets, ctx.audio, ctx),
  }),
  "runt-hagen": (ctx) => ({
    theme: "pony",
    mode: new RuntHagenMode(ctx.assets, ctx.audio, ctx),
  }),
  hopptavling: (ctx) => ({
    theme: "pony",
    mode: new ShowJumpingMode(ctx.assets, ctx.audio, ctx),
  }),
  galopplopp: (ctx) => ({
    theme: "pony",
    mode: new GallopRaceMode(ctx.assets, ctx.audio, ctx),
  }),
  guldapplejakt: (ctx) => ({
    theme: "pony",
    mode: new GoldenAppleMode(ctx.assets, ctx.audio, ctx),
  }),
  ponnyspa: (ctx) => ({
    theme: "pony",
    mode: new PonySpaMode(ctx.assets, ctx.audio, ctx),
  }),
  "horse-day": (ctx) => ({ theme: "pony", mode: new HorseDayMode(ctx) }),
  "horse-walk": (ctx) => ({
    theme: "pony",
    mode: new HorseForestWalkMode(ctx.assets, ctx.audio, ctx),
  }),
  train: (ctx) => ({
    theme: "train",
    mode: new RailShooterMode(ctx.audio, ctx),
  }),
  // Robotfältet is the robot swarm game (the first Robot Train): five stops, one element a shot.
  // Its shot data goes to the frame every game shares; the station and the count stay in its own tile.
  robotfaltet: (ctx) => {
    let last: TrainStats | null = null;
    let shotNo = 0;
    let shown = -1;
    const show = (total: number) => {
      if (!last) return;
      shown = total;
      ctx.showStats({
        shotLabel: L("Utslag ", "Shot ") + shotNo,
        measured: last.measured,
        distanceM: Math.round(last.distance),
        gameDistanceM: Math.round(last.gameDistance),
        multiplierLabel: "×10",
        ballSpeedMs: last.launch.ballSpeedMs,
        launchAngleDeg: (last.launch.launchAngle * 180) / Math.PI,
        scoreLabel: L("Robotar", "Robots"),
        scoreValue: String(total),
      });
    };
    let total = 0;
    return {
      theme: "train",
      mode: new TrainMode(
        ctx.audio,
        {
          setHint: (text, step) => ctx.setHint(text, step),
          station: (shot, name, color) => {
            shotNo = shot;
            if (shot === 1) total = 0;
            ctx.overlay.train?.station(shot, name, color);
          },
          stats: (stats) => {
            last = stats;
            ctx.overlay.train?.stats(stats);
            show(total);
          },
          score: (hits, sum, index) => {
            ctx.overlay.train?.score(hits, sum, index);
            total = sum;
            if (sum !== shown) show(sum);
          },
          showResults: (showIt, text) => ctx.onTrainResults(showIt, text),
        },
        ctx.renderer,
        "robotfaltet",
      ),
    };
  },
  zombietaget: (ctx) => ({
    theme: "train",
    mode: new ZombieTrainMode(ctx.audio, ctx),
  }),
  "garden-adventure": (ctx) => ({ theme: "train", mode: new GardenAdventureMode(ctx.audio, ctx) }),
  "garden-3d": (ctx) => ({ theme: "train", mode: new GardenDefenceMode(ctx.audio, ctx) }),
  tradgardskriget: (ctx) => ({
    theme: "train",
    mode: new GardenWarMode(ctx.audio, ctx),
  }),
  "crystal-front": (ctx) => ({
    theme: "arena",
    mode: new CrystalFrontMode(ctx.audio, ctx),
  }),
  blocks: (ctx) => ({
    theme: "arena",
    mode: new BlocksMode(ctx.audio, ctx),
  }),
  "blockkaos-story": (ctx) => ({
    theme: "arena",
    mode: new BlockkaosTrilogyMode(ctx.audio, ctx, "story", "blockkaos-story"),
  }),
  "blockkaos-bomb": (ctx) => ({
    theme: "arena",
    mode: new BlockkaosTrilogyMode(ctx.audio, ctx, "bomb", "blockkaos-bomb"),
  }),
  "blockkaos-range": (ctx) => ({
    theme: "arena",
    mode: new BlockkaosTrilogyMode(ctx.audio, ctx, "range", "blockkaos-range"),
  }),
  bowling: (ctx) => ({
    theme: "arena",
    mode: new BowlingMode(ctx.audio, ctx),
  }),
  "goal-shots": (ctx) => ({
    theme: "arena",
    mode: new GoalShotsMode(ctx.audio, ctx, "football"),
  }),
  football: (ctx) => ({
    theme: "arena",
    mode: new GoalShotsMode(ctx.audio, ctx, "football"),
  }),
  bandy: (ctx) => ({
    theme: "arena",
    mode: new GoalShotsMode(ctx.audio, ctx, "bandy"),
  }),
  hockey: (ctx) => ({
    theme: "arena",
    mode: new GoalShotsMode(ctx.audio, ctx, "hockey"),
  }),
  "desert-marksman": (ctx) => ({
    theme: "arena",
    mode: new DesertMarksmanMode(ctx),
  }),
  "wind-gate": (ctx) => ({
    theme: "pony",
    mode: new MagicGolfMode(ctx.audio, ctx, true),
  }),
  "magic-golf": (ctx) => ({
    theme: "pony",
    mode: new MagicGolfMode(ctx.audio, ctx),
  }),
  "dino-safari": (ctx) => ({
    theme: "pony",
    mode: new DinoSafariMode(ctx.audio, ctx),
  }),
  "pirate-island": (ctx) => ({
    theme: "arena",
    mode: new PirateIslandMode(ctx.audio, ctx),
  }),
  "space-hop": (ctx) => ({
    theme: "arena",
    mode: new SpaceHopMode(ctx.audio, ctx),
  }),
  "candy-land": (ctx) => ({
    theme: "pony",
    mode: new CandyLandMode(ctx.audio, ctx),
  }),
  "block-valley": (ctx) => ({
    theme: "pony",
    mode: new BlockValleyMode(ctx.audio, ctx),
  }),
  "zombie-garden": (ctx) => ({
    theme: "pony",
    mode: new ZombieGardenMode(ctx.audio, ctx),
  }),
  "giant-garden": (ctx) => ({
    theme: "pony",
    mode: new GiantGardenMode(ctx.audio, ctx),
  }),
  "horse-golf": (ctx) => ({
    theme: "pony",
    mode: new HorseGolfMode(ctx.audio, ctx),
  }),
  "driving-range": (ctx) => ({
    theme: "pony",
    mode: new DrivingRangeMode(ctx),
  }),
  "boss-battle": (ctx) => ({
    theme: "arena",
    mode: new BossBattleMode(ctx),
  }),
  "robot-golf": (ctx) => ({
    theme: "pony",
    mode: new RobotGolfMode(ctx.audio, ctx),
  }),
  "autumn-ridge": (ctx) => ({
    theme: "pony",
    mode: new AutumnRidgeMode(ctx.audio, ctx),
  }),
  "cliff-coast": (ctx) => ({
    theme: "pony",
    mode: new CliffCoastMode(ctx.audio, ctx),
  }),
  "old-heath": (ctx) => ({
    theme: "pony",
    mode: new OldHeathMode(ctx.audio, ctx),
  }),
  "block-kingdom": (ctx) => ({
    theme: "pony",
    mode: new BlockKingdomMode(ctx.audio, ctx),
  }),
  "duck-pond": (ctx) => ({ theme: "arena", mode: new DuckPondMode(ctx) }),
  "bubble-shooter": (ctx) => ({ theme: "arena", mode: new BubbleShooterMode(ctx) }),
  "mini-golf": (ctx) => ({ theme: "arena", mode: new MiniGolfMode(ctx) }),
  bullseye: (ctx) => ({ theme: "arena", mode: new TargetGameMode(ctx) }),
  dart: (ctx) => ({
    theme: "arena",
    mode: new DartMode(ctx),
  }),
};

export function createRegisteredMode(id: PlayableModeId, ctx: ModeContext) {
  const factory = MODE_REGISTRY[id];
  if (!factory) throw new Error("Okänt spelläge: " + id);
  return factory(ctx);
}
