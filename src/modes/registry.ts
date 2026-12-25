import { L } from "../i18n/index";
import type { PlayableModeId } from "../catalog/types";
import { BandyMode } from "./arena/BandyMode";
import { BlocksMode } from "./arena/BlocksMode";
import { BowlingMode } from "./arena/BowlingMode";
import { FootballMode } from "./arena/FootballMode";
import { HockeyMode } from "./arena/HockeyMode";
import { GallopRaceMode } from "./pony/GallopRaceMode";
import { GoldenAppleMode } from "./pony/GoldenAppleMode";
import { KnattecupenMode } from "./pony/KnattecupenMode";
import { PonyMode } from "./pony/PonyMode";
import { PonySpaMode } from "./pony/PonySpaMode";
import { RuntHagenMode } from "./pony/RuntHagenMode";
import { ShowJumpingMode } from "./pony/ShowJumpingMode";
import { LostTempleMode } from "./scifi/LostTempleMode";
import { HyperRailMode } from "./train/HyperRailMode";
import { GardenWarfareMode } from "./train/GardenWarfareMode";
import { ClassicGardenMode } from "./train/ClassicGardenMode";
import { GardenBoardMode } from "./train/GardenBoardMode";
import { TrainMode, type TrainStats } from "./train/TrainMode";
import { RailShooterMode } from "./train/RailShooterMode";
import { ZombieTrainMode } from "./train/ZombieTrainMode";
import { DuckHuntMode } from "./arena/DuckHuntMode";
import { BubbleShooterMode } from "./arena/BubbleShooterMode";
import { DartMode } from "./dart/DartMode";
import { TargetGameMode } from "./arena/TargetGameMode";
import { MagicGolfMode } from "./fantasy/MagicGolfMode";
import { DinoSafariMode } from "./fantasy/DinoSafariMode";
import { PirateIslandMode } from "./fantasy/PirateIslandMode";
import { SpaceHopMode } from "./fantasy/SpaceHopMode";
import { CandyLandMode } from "./fantasy/CandyLandMode";
import { MinecraftGolfMode } from "./fantasy/MinecraftGolfMode";
import { PvzGolfMode } from "./fantasy/PvzGolfMode";
import { GiantGardenMode } from "./fantasy/GiantGardenMode";
import { HorseGolfMode } from "./fantasy/HorseGolfMode";
import { RobotGolfMode } from "./fantasy/RobotGolfMode";
import { AutumnRidgeMode } from "./fantasy/AutumnRidgeMode";
import { PebbleBeachMode } from "./fantasy/PebbleBeachMode";
import { StAndrewsMode } from "./fantasy/StAndrewsMode";
import { GalekinMinecraftMode } from "./fantasy/GalekinMinecraftMode";
import { DrivingRangeMode } from "./fantasy/DrivingRangeMode";
import { BossBattleMode } from "./fantasy/BossBattleMode";
import { Dust2AwpMode } from "./shooter/Dust2AwpMode";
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
          setHint: (text) => ctx.setHint(text),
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
  "hyper-rail": (ctx) => ({ theme: "train", mode: new HyperRailMode(ctx) }),
  zombietaget: (ctx) => ({
    theme: "train",
    mode: new ZombieTrainMode(ctx.audio, ctx),
  }),
  "garden-3d": (ctx) => ({ theme: "train", mode: new GardenWarfareMode(ctx.audio, ctx) }),
  "garden-board": (ctx) => ({ theme: "train", mode: new ClassicGardenMode(ctx.audio, ctx) }),
  tradgardskriget: (ctx) => ({
    theme: "train",
    mode: new GardenBoardMode(ctx.audio, ctx),
  }),
  "lost-temple": (ctx) => ({
    theme: "arena",
    mode: new LostTempleMode(ctx.audio, ctx),
  }),
  blocks: (ctx) => ({
    theme: "arena",
    mode: new BlocksMode(ctx.audio, ctx),
  }),
  bowling: (ctx) => ({
    theme: "arena",
    mode: new BowlingMode(ctx.audio, ctx),
  }),
  football: (ctx) => ({
    theme: "arena",
    mode: new FootballMode(ctx.audio, ctx),
  }),
  bandy: (ctx) => ({
    theme: "arena",
    mode: new BandyMode(ctx.audio, ctx),
  }),
  hockey: (ctx) => ({
    theme: "arena",
    mode: new HockeyMode(ctx.audio, ctx),
  }),
  "dust2-awp": (ctx) => ({
    theme: "arena",
    mode: new Dust2AwpMode(ctx),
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
  "minecraft-golf": (ctx) => ({
    theme: "pony",
    mode: new MinecraftGolfMode(ctx.audio, ctx),
  }),
  "pvz-golf": (ctx) => ({
    theme: "pony",
    mode: new PvzGolfMode(ctx.audio, ctx),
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
  "pebble-beach": (ctx) => ({
    theme: "pony",
    mode: new PebbleBeachMode(ctx.audio, ctx),
  }),
  "st-andrews": (ctx) => ({
    theme: "pony",
    mode: new StAndrewsMode(ctx.audio, ctx),
  }),
  "galekin-minecraft": (ctx) => ({
    theme: "pony",
    mode: new GalekinMinecraftMode(ctx.audio, ctx),
  }),
  "duck-hunt": (ctx) => ({ theme: "arena", mode: new DuckHuntMode(ctx) }),
  "bubble-shooter": (ctx) => ({ theme: "arena", mode: new BubbleShooterMode(ctx) }),
  bullseye: (ctx) => ({ theme: "arena", mode: new TargetGameMode(ctx, "bullseye") }),
  "tre-i-rad": (ctx) => ({ theme: "arena", mode: new TargetGameMode(ctx, "tre-i-rad") }),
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
