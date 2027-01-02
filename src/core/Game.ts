import { prepareStoryTerrain } from "../modes/arena/blockkaos/prepareStoryTerrain";
import { setSoftwareTerrain, terrainLayersPending } from "../modes/fantasy/course/realistic/terrainTextures";
import * as THREE from "three";
import type { PlayableModeId } from "../catalog/types";
import { WORLD_CATALOG } from "../catalog/world";
import { localizeGame, localizeGroup } from "../i18n/catalog";
import { getCardArtUrl, getLoadingArtUrl } from "../ui/menuArtwork";
import { getLocale, L, onLocaleChange, setLocale, t, type Locale } from "../i18n/index";
import { MenuMode } from "../modes/menu/MenuMode";
import { herd, type PonyChoice } from "../modes/pony/herd";
import { PonyMode } from "../modes/pony/PonyMode";
import { createRegisteredMode } from "../modes/registry";
import { strokeIndexes, getCourseLayout } from "../ui/courseLayoutMap";
import type { ChoiceSpec, GameMode, ModeContext, ModeId, RewardEvent } from "../modes/types";
import { MenuNavigator, type MenuPick } from "../nav/MenuNavigator";
import { pickChoiceIndexFromShot } from "../ui/menuBallFlight";
import { Overlay } from "../ui/overlay";
import { loadHorseAssets, type HorseAssets } from "./assets";
import { GameAudio } from "./audio";
import { sideFromShot, SwingBus, type ShotEvent, type ShotImpactEvent } from "./events";
import { calibratedShot, getBallOffsetCm, setBallOffsetCm } from "./ballOffset";
import { applyPlayerProfileToShot, getPlayerProfile, onPlayerProfileChange, setPlayerProfile, type PlayerProfile } from "./playerProfile";
import { HardwareLink } from "./hardware";
import { HqLink, hqDraws, isHqHost, toggleHqFullscreen } from "./hq";
import { isStartupChoiceOpen, maybeShowStartupChoice, startupChoiceShot } from "../ui/startupChoice";
import type { HqSource } from "../modes/fantasy/course/hq/hqHole";
import { KeyboardControls } from "./input";
import { prepareClickScene } from "../modes/shared/clickSurface";
import { createPostPipeline, type PostPipeline } from "./postPipeline";
import { launchFromShot } from "../physics/launch";
import { askConfirm, isConfirmOpen } from "../ui/confirmDialog";
import { PlayerHud } from "../ui/playerHud";
import { getRoundSetup, PLAYER_COLORS, playerAssistLevel } from "../modes/fantasy/course/roundSetup";
import { getCourseLookPreset, getGolfLaunchOptions } from "../modes/fantasy/course/golfLaunchOptions";
import { assistProfile } from "../modes/fantasy/course/ballDynamics";
import { Narrator } from "./narrator";
import { activePartySeat, getParty, onPartyPoints } from "./party";
import { awardCoins, noteHit, noteSwing, personalScaleFor, SWINGS_TO_CALIBRATE } from "./players";

/** Modes with no shot panel of their own: they get the plain one, so club data shows in every game. */
const GENERIC_STATS_MODES = new Set<string>(["pony"]);

const TRANSITION_MS = 680;
const PREVIEW_MS = 1600;

/** Games whose Shift + click searches the drawn ground with the shared cached raycasts. */
const PREPARED_CLICK_MODES = new Set<string>([
  "pony", "knattecupen", "runt-hagen", "hopptavling", "galopplopp", "guldapplejakt", "ponnyspa",
  "horse-day", "horse-walk", "robotfaltet", "zombietaget", "garden-3d", "tradgardskriget", "garden-adventure", "bullseye", "crystal-front",
]);

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly post: PostPipeline | null;
  private inPostPass = false;
  private readonly bus = new SwingBus();
  private readonly audio = new GameAudio();
  /** The saved players' card, banners and sticker book (see core/players.ts). */
  private readonly playerHud = new PlayerHud();
  private readonly narrator = new Narrator({
    isMuted: () => this.audio.isMuted(),
    locale: () => getLocale(),
  });
  /** The last swing played in a game: whose it was, and whether it has been paid as a hit. */
  private lastSwing: { seat: number; hit: boolean } | null = null;
  private readonly overlay: Overlay;
  private readonly input: KeyboardControls;
  private readonly hardware: HardwareLink;
  /** Swingworld HQ, when it is chosen to draw the course (hq.ts). */
  private readonly hq = new HqLink(() => {
    if (performance.now() - this.last > 14) this.step();
  });
  private readonly navigator = new MenuNavigator(WORLD_CATALOG);
  private assets: HorseAssets | null = null;
  private mode: GameMode | null = null;
  private last = performance.now();
  private softwareGL: WebGL2RenderingContext | null = null;
  private drawFence: WebGLSync | null = null;
  private loadToken = 0;
  private storyLoad?: AbortController;
  /** True between a course being made and its first hole being laid out: nothing is drawn or stepped yet. */
  private building = false;
  /** The course loading page is held until the HQ loading curtain covers the window (Unreal HQ host). */
  private hqLoaderHold: number | null = null;
  /** A course being drawn under its loading page (see loadCourse). */
  private warm: { count: number; frames: number; calm: number; since: number } | null = null;
  /** True while pictures and other files are still coming in. */
  private assetsLoading = false;
  private raf = 0;
  private started = false;
  private choice: ChoiceSpec | null = null;
  private choiceLock = false;
  private feedingChoice: ChoiceSpec | null = null;
  private straightAtFeed = false;
  private straightAtChoice = false;
  private menuLock = false;
  private menuToken = 0;
  private menuTimer: number | null = null;
  private previewTimer: number | null = null;
  private nextPlayerTimer: number | null = null;
  private unsubPartyPoints: (() => void) | null = null;
  private canvasPointerDown: ((event: PointerEvent) => void) | null = null;
  private inWorldMenu = false;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    onPlayerProfileChange(() => this.audio.uiProfileSwitch());
    // MSAA is fixed at context creation. Detect CPU rasterizers before
    // allocating the drawing buffer so they avoid multisampling even in
    // modes that render directly to the canvas without post-processing.
    const probe = document.createElement("canvas").getContext("webgl2");
    const info = probe?.getExtension("WEBGL_debug_renderer_info");
    const software = !!probe && !!info && /SwiftShader|llvmpipe|softpipe/i.test(probe.getParameter(info.UNMASKED_RENDERER_WEBGL));
    probe?.getExtension("WEBGL_lose_context")?.loseContext();
    setSoftwareTerrain(software);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !software });
    const gl = this.renderer.getContext?.();
    if (software && "fenceSync" in gl) this.softwareGL = gl as WebGL2RenderingContext;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, software ? 0.375 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !software;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // (three r188 has no soft PCF: asking for it only logs a warning and gives this)
    {
      const manager = THREE.DefaultLoadingManager;
      const onStart = manager.onStart;
      const onLoad = manager.onLoad;
      const onError = manager.onError;
      manager.onStart = (...args) => {
        this.assetsLoading = true;
        onStart?.(...args);
      };
      manager.onLoad = () => {
        this.assetsLoading = false;
        onLoad?.();
      };
      manager.onError = (url) => {
        onError?.(url);
      };
    }
    this.post = software ? null : createPostPipeline(this.renderer);
    {
      const rawRender = this.renderer.render.bind(this.renderer);
      this.renderer.render = ((scene: THREE.Object3D, camera: THREE.Camera) => {
        if (software) this.renderer.shadowMap.enabled = false;
        const isMainGameplayRender =
          !this.inPostPass &&
          this.renderer.getRenderTarget() === null &&
          !this.inWorldMenu &&
          Boolean(this.mode) &&
          this.mode?.id !== "menu";
        if (
          !isMainGameplayRender ||
          !this.post ||
          !(scene instanceof THREE.Scene) ||
          // (a flat, drawn scene — a board game — is shown as drawn: no bloom, grade or vignette)
          scene.userData.flat === true
        ) {
          rawRender(scene, camera);
          return;
        }
        this.inPostPass = true;
        try {
          this.post.render(scene, camera);
        } finally {
          this.inPostPass = false;
        }
      }) as typeof this.renderer.render;
    }

    this.overlay = new Overlay(uiRoot, {
      onStart: () => this.startPlay(),
      onPony: () => undefined,
      onTrain: () => undefined,
      onFullscreen: () => this.toggleFullscreen(),
      onRestart: () => this.restartMode(),
      onBack: () => this.goBack(),
      onWorld: () => this.enterWorld(),
      onChoosePony: (id) => this.choosePony(id),
      onTreat: (kind) => this.giveTreat(kind),
      onReady: () => this.bus.emitBallReady("keyboard"),
      onTest: (kind) => this.input.fireTestShot(kind),
      onSide: (side) => this.input.fireSide(side),
      onPlayAgain: () => this.restartMode(),
      onPointer: (clientX, side) => this.firePointer(clientX, side),
      onMenuChoice: (index) => this.selectMenuChoice(index),
      onLaunchMode: (modeId) => this.launch(modeId),
      onMenuHover: () => this.audio.uiHover(),
    });

    this.input = new KeyboardControls(this.bus, {
      onFullscreen: () => this.toggleFullscreen(),
      onBack: () => this.goBack(),
      onRestart: () => this.restartMode(),
    });
    this.hardware = new HardwareLink(this.bus);
    onLocaleChange(() => {
      if (this.inWorldMenu) {
        const view = this.navigator.view();
        if (this.choice) {
          this.choice.left = view.left.name;
          this.choice.right = view.right.name;
        }
        this.overlay.world?.updateView?.(view, t("menu.prompt"));
      }
    });

    this.bus.onBallReady((event) => this.mode?.onBallReady(event));
    this.bus.onImpact((event) => this.onImpact(event));
    this.bus.onShot((event) => this.onShot(event));
    // a game's score rose: a hit for whoever swung (games that keep their own turns say so themselves)
    this.unsubPartyPoints = onPartyPoints((seat) => {
      if (!this.mode?.activeSeat) this.playerHit(seat, true, true);
    });
    if (typeof window !== "undefined" && window.location) void this.narrator.loadManifest();

    window.addEventListener("resize", this.resize);
    window.addEventListener("pointerdown", () => this.audio.unlock(), { once: true });
    window.addEventListener("keydown", () => this.audio.unlock(), { once: true });
    this.canvasPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      if (!this.started) return;
      // In menus and choice overlays, mouse clicks on empty space MUST do nothing.
      // Real golf shots still go through bus.onShot -> resolveMenuShot (nearest target).
      if (this.inWorldMenu || this.choice) return;
      if (this.mode?.onCanvasPointer?.(event)) return;
      if (event.shiftKey) {
        const spot = this.mode?.clickTarget?.(event) ?? null;
        if (spot) {
          this.audio.unlock();
          this.input.setAimFromClientX(event.clientX);
          this.input.fireAt(spot);
        } else this.firePointer(event.clientX);
      } else {
        this.input.setAimFromClientX(event.clientX);
      }
    };
    canvas.addEventListener("pointerdown", this.canvasPointerDown);
    this.resize();
    if (new URLSearchParams(window.location.search).get("dev") === "1") {
      (window as unknown as Record<string, unknown>).__swingworld = {
        getDiagnostics: () => this.getDiagnostics(),
        getMode: () => this.mode,
        enterMode: (id: ModeId) => this.enter(id),
        launch: (id: ModeId) => this.launch(id),
        enterWorld: () => this.enterWorld(),
        restart: () => this.restartMode(),
        emitShot: (shot: Omit<ShotEvent, "at">) => this.bus.emitShot(shot),
        selectMenuChoice: (index: number) => this.selectMenuChoice(index),
        goBack: () => this.goBack(),
        getLocale: () => getLocale(),
        setLocale: (loc: Locale) => setLocale(loc),
        getPlayerProfile: () => getPlayerProfile(),
        setPlayerProfile: (profile: PlayerProfile) => setPlayerProfile(profile),
        getBallOffsetCm: () => getBallOffsetCm(),
        setBallOffsetCm: (cm: number) => setBallOffsetCm(cm),
        openStickerBook: (show = true) => this.playerHud.toggleBook(show),
        setReadySignalPreview: (state: "ready" | "offline" | "idle" | null) => this.hardware.setReadySignalPreview(state),
      };
      const preview = new URLSearchParams(window.location.search).get("readySignal");
      if (preview === "ready" || preview === "offline" || preview === "idle") {
        window.setTimeout(() => this.hardware.setReadySignalPreview(preview), 0);
      }
    }
  }

  getDiagnostics() {
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const webglRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    return {
      modeId: this.mode?.id ?? null,
      inWorldMenu: this.inWorldMenu,
      menuLock: this.menuLock,
      choiceActive: Boolean(this.choice),
      memory: {
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
      },
      render: {
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
      },
      webglRenderer,
    };
  }

  private firePointer(clientX: number, side?: "left" | "right"): void {
    if (!this.started) return;
    this.audio.unlock();
    const kind = this.inWorldMenu || this.choice ? "menu" : this.mode?.id === "pony" ? "roll" : "aim";
    this.input.firePointer(clientX, side, kind);
  }

  async boot(): Promise<void> {
    this.overlay.setLoading(true);
    try {
      this.assets = await loadHorseAssets(({ loaded, total }) => {
        if (!total) return;
        const percent = Math.floor(100 * loaded / total);
        this.overlay.setLoading(true, loaded >= total
          ? L("Steg 2 av 2 · Förbereder modeller", "Step 2 of 2 · Preparing models")
          : L(`Steg 1 av 2 · Hämtar modeller ${percent} %`, `Step 1 of 2 · Downloading models ${percent}%`));
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : L("Kunde inte ladda hästarna", "Could not load the horses");
      this.overlay.setLoading(true, message);
      return;
    }
    this.overlay.setLoading(false);
    // Open directly on the main mode-selection menu (no separate splash page).
    // Audio unlocks on the first pointer/key gesture via the window listeners.
    this.started = true;
    this.overlay.showPlay();
    const autoMode = new URLSearchParams(window.location.search).get("mode") as ModeId | null;
    // A direct minigame link has no menu to show. Avoid loading the entire
    // card grid and compiling a temporary menu scene before the game.
    const direct = autoMode && autoMode !== "menu" && Object.hasOwn(WORLD_CATALOG.games, autoMode) && !this.isHeavy(WORLD_CATALOG.games[autoMode]);
    if (direct) this.launch(autoMode);
    else this.enterWorld();
    this.hardware.start();
    maybeShowStartupChoice();
    if (autoMode && !direct && autoMode !== "menu") window.setTimeout(() => this.launch(autoMode), 250);
    this.last = performance.now();
    this.loop();
  }

  private startPlay(): void {
    this.started = true;
    this.audio.unlock();
    this.audio.ui();
    this.overlay.showPlay();
    this.navigator.reset();
    this.enterWorld();
  }

  private enterWorld(play = true): void {
    this.clearMenuTimers();
    this.navigator.reset();
    this.inWorldMenu = true;
    this.enter("menu");
    if (play && this.started) this.showWorldMenu();
  }

  private goBack(confirmed = false): void {
    if (!this.started) return;
    if (this.menuLock) return;
    if (this.storyLoad) {
      this.enter("menu");
      return;
    }
    if (this.navigator.currentGamePreview()) {
      this.clearPreviewTimer();
      this.navigator.closePreview();
      this.audio.uiBack();
      this.showWorldMenu();
      return;
    }
    if (this.inWorldMenu) {
      if (this.navigator.isRoot()) return;
      this.audio.uiBack();
      this.applyMenuPick(this.navigator.goBack(), "left");
      return;
    }
    if (this.mode && this.mode.id !== "menu") {
      // Leaving a round that is being played is asked about first; a stray press must not throw it away.
      if (!confirmed && this.mode.hasUnfinishedPlay?.()) {
        if (isConfirmOpen()) return;
        void askConfirm({
          title: L("Avbryta rundan?", "Leave the round?"),
          text: L("Rundan är inte färdigspelad. Om du går tillbaka till banlistan försvinner den.", "The round is not finished. Going back to the course list throws it away."),
          yes: L("Avbryt rundan", "Leave the round"),
          no: L("Fortsätt spela", "Keep playing"),
        }).then((yes) => {
          if (yes) this.goBack(true);
        });
        return;
      }
      this.clearMenuTimers();
      this.audio.uiBack();
      this.inWorldMenu = true;
      this.enter("menu");
    }
  }

  private modeContext(): ModeContext {
    return {
      assets: this.assets!,
      audio: this.audio,
      renderer: this.renderer,
      softwareRenderer: !!this.softwareGL,
      overlay: this.overlay,
      setHint: (text, step) => this.overlay.setHint(text, step),
      setChoice: (choice) => (choice ? this.setChoice(choice) : this.clearChoice()),
      showResults: (show, text) => this.overlay.showResults(show, text),
      showStats: (stats) => this.overlay.showStats?.(stats),
      switchMode: (id) => this.enter(id),
      enterWorld: () => this.enterWorld(),
      leave: () => this.goBack(),
      onPonyReward: (show) => this.onReward(show),
      onPonySelect: (show) => this.onPonySelect(show),
      onTrainResults: (show, text) => this.onTrainResults(show, text),
      strokeIndexes: id => strokeIndexes(getCourseLayout(id)?.holes ?? []),
      reward: (event) => this.onGameReward(event),
    };
  }

  /** Whose swing the next one is (seat 0..3) and how many are playing: the game's own turn order, or the shared party's. */
  private seats(): { seat: number; count: number } {
    const party = getParty();
    const count = Math.max(1, Math.min(4, Math.round(this.mode?.seatCount?.() ?? party.count)));
    const seat = Math.max(0, Math.min(count - 1, Math.round(this.mode?.activeSeat?.() ?? party.active)));
    return { seat, count };
  }

  private seatColor(seat: number): string {
    return getRoundSetup().players[seat]?.color ?? PLAYER_COLORS[seat % PLAYER_COLORS.length];
  }

  /** A swing has been played in a game: it is counted, measured and paid for the saved player in that seat. */
  private noteSwingPlayed(seat: number, event: ShotEvent): void {
    if (!this.mode || this.mode.id === "menu") return;
    // the swing before this one never scored: that player's run of hits is over
    if (this.lastSwing && !this.lastSwing.hit && !this.mode.activeSeat) noteHit(this.lastSwing.seat, false);
    this.lastSwing = { seat, hit: false };
    const measured = event.source === "hardware" && event.ballSpeedMs !== undefined;
    const out = noteSwing(seat, this.mode.id, measured ? event.ballSpeedMs : undefined);
    this.playerHud.swing(seat, this.seatColor(seat), out, measured);
    if (out.levelUp) this.narrator.say("level-up", true);
    else if (out.stickers.some((s) => s.id === "rocket")) this.narrator.say("rocket", true);
    else if (out.stickers.length > 0) this.narrator.say("sticker", true);
    else if (out.calibrated) this.narrator.say("calibrated", true);
    else if (measured && out.swingsToCalibrate === SWINGS_TO_CALIBRATE - 1) this.narrator.say("calibrating");
  }

  /** A swing scored (or, with `hit` false, did not). `praise`: the narrator may say so. */
  private playerHit(seat: number, hit: boolean, praise: boolean): void {
    if (hit && this.lastSwing && this.lastSwing.seat === seat) {
      if (this.lastSwing.hit) return; // one swing is one hit, however many times the score ticks up
      this.lastSwing.hit = true;
    }
    const out = noteHit(seat, hit);
    if (!hit) return;
    this.playerHud.reward(seat, this.seatColor(seat), out);
    if (out.levelUp) this.narrator.say("level-up", true);
    else if (out.stickers.length > 0) this.narrator.say("sticker", true);
    else if (praise) this.narrator.say(out.streak > 0 && out.streak % 3 === 0 ? "streak" : out.streak === 2 ? "great" : "nice");
  }

  /** Coins and hits a game hands out itself (golf: a hole played out, a shot that scored). */
  private onGameReward(event: RewardEvent): void {
    const seat = Math.max(0, Math.min(3, Math.round(event.seat ?? this.lastSwing?.seat ?? 0)));
    if (event.hit !== undefined) this.playerHit(seat, event.hit, false);
    if (event.coins !== undefined && event.coins > 0) {
      const out = awardCoins(seat, event.coins);
      this.playerHud.reward(seat, this.seatColor(seat), out);
      if (out.levelUp) this.narrator.say("level-up", true);
      else if (out.stickers.length > 0) this.narrator.say("sticker", true);
    }
  }

  private enter(id: ModeId, startNow = true): void {
    if (!this.assets) return;
    if (this.storyLoad) {
      this.storyLoad.abort();
      this.storyLoad = undefined;
      this.loadToken++;
      this.building = false;
      if (id !== "menu") this.overlay.hideCourseLoading(false);
    }
    this.clearNextPlayerTimer();
    this.audio.stopAll?.();
    this.mode?.dispose();
    this.renderer.renderLists?.dispose?.();
    this.playerHud.clearNotifications();
    this.bus.resetLatch();
    this.choice = null;
    this.choiceLock = false;
    this.straightAtFeed = false;
    this.straightAtChoice = false;
    this.overlay.showChoices(null);
    this.overlay.showResults(false);
    this.overlay.showStats?.(null);
    this.audio.unlock();

    if (id === "menu") {
      // (leaving while a course was loading: the loading page goes with it)
      this.loadToken += 1;
      this.warm = null;
      this.hqLoaderHold = null;
      this.building = false;
      if (this.overlay.courseLoadingShown === true) this.overlay.hideCourseLoading(false);
      this.overlay.hidePonyStage?.();
      this.mode = new MenuMode();
      this.overlay.setTheme("menu", "menu");
      this.overlay.setGameFrame?.(null);
      if (this.started) {
        this.inWorldMenu = true;
        this.overlay.hideWorldMenu();
        this.showWorldMenu();
      } else {
        this.overlay.showStart();
      }
    } else {
      this.inWorldMenu = false;
      this.overlay.hideWorldMenu();
      const created = createRegisteredMode(id as PlayableModeId, this.modeContext());
      if (!created.usePonyStage) this.overlay.hidePonyStage?.();
      this.mode = created.mode;
      this.overlay.showPlay();
      if (created.usePonyStage) this.overlay.showPonyPlay?.(L("Slå ut bollen!", "Hit the ball out!"), "sol");
      this.overlay.setTheme(created.theme, id);
      // every game outside golf shares one frame: the game's card, whose turn it is, the tally
      const def = WORLD_CATALOG.games[id] ?? (id === "football" || id === "bandy" || id === "hockey" ? WORLD_CATALOG.games["goal-shots"] : undefined);
      // (golf has its own card, and so do the three games whose own read-out fills that corner)
      const golf = !def || def.group === "fantasy-golf" || id === "dart" || id === "boss-battle" || id === "crystal-front";
      const group = def ? WORLD_CATALOG.groups[def.group] : undefined;
      this.overlay.setGameFrame?.(golf || !def ? null : {
        title: localizeGame(def).name,
        sub: group && group.id !== "world" ? localizeGroup(group).name : "Swingworld",
        art: getCardArtUrl(id),
      });
    }
    this.lastSwing = null;
    if (!startNow) return;
    this.mode.start();
    this.resize();
    if (id !== "menu") this.narrator.say("welcome");
    if (PREPARED_CLICK_MODES.has(id)) {
      const mode = this.mode;
      // Prepare the cached click raycasts while the player looks at the game, before the first click.
      const run = () => {
        if (this.mode !== mode) return;
        const inner = (mode as unknown as { inner?: GameMode }).inner ?? mode;
        if (inner.scene) prepareClickScene(inner.scene);
      };
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 1500 });
      else window.setTimeout(run, 300);
    }
  }

  private showWorldMenu(prompt = t("menu.prompt")): void {
    const view = this.navigator.view();
    this.inWorldMenu = true;
    this.menuLock = false;
    this.choiceLock = false;
    this.choice = {
      left: view.left.name,
      right: view.right.name,
      onLeft: () => this.applyMenuPick(this.navigator.onSide("left"), "left"),
      onRight: () => this.applyMenuPick(this.navigator.onSide("right"), "right"),
    };
    this.input.setChoiceAim(true);
    this.overlay.showWorldMenu(view, prompt);
    this.bus.resetLatch();
  }

  private onPonySelect(show: boolean): void {
    if (!show) {
      this.clearChoice();
      return;
    }
    this.overlay.showPonySelect(true);
    this.ponyGroups(["sol", "havre", "fjord", "sno", "silver"], ["natt", "kanel", "domino", "prick", "kola"]);
  }

  private ponyGroups(left: PonyChoice[], right: PonyChoice[]): void {
    if (!(this.mode instanceof PonyMode)) return;
    this.mode.previewPonies(left, right);
    const label = (group: PonyChoice[]) => {
      if (group.length === 1) return herd[group[0]].name;
      if (group.length === 2) return group.map((id) => herd[id].name).join(" & ");
      if (group.length === 3) return group.includes("sol") ? L("Gyllene", "Golden") : L("Fläckiga", "Spotted");
      return group.includes("sol") ? L("Ljusa", "Light") : L("Fler färger", "More colors");
    };
    const pick = (group: PonyChoice[]) => {
      if (group.length === 1) return this.choosePony(group[0]);
      const split = group.length === 5 && group.includes("sol") ? 3 : Math.floor(group.length / 2);
      this.ponyGroups(group.slice(0, split), group.slice(split));
    };
    this.setChoice({ left: label(left), right: label(right), onLeft: () => pick(left), onRight: () => pick(right) });
  }

  private onReward(show: boolean): void {
    if (!show) {
      if (this.mode instanceof PonyMode && (this.choice?.left === "Äpple" || this.choice?.left === "Apple")) this.clearChoice();
      return;
    }
    this.straightAtFeed = false;
    this.feedingChoice = {
      left: L("Äpple", "Apple"),
      right: L("Morot", "Carrot"),
      onLeft: () => this.giveTreat("apple"),
      onRight: () => this.giveTreat("carrot"),
    };
    this.setChoice(this.feedingChoice);
  }

  private onTrainResults(show: boolean, text = ""): void {
    this.overlay.showResults(show, text);
    this.clearChoice();
  }

  private openPonySubmenu(): void {
    this.setChoice({
      left: L("Byt ponny", "Switch pony"),
      right: L("Fler ponnyspel", "More pony games"),
      prompt: L(
        "Vänster: Byt ponny · Höger: Knattecupen & Runt hagen",
        "Left: Switch pony · Right: Junior Cup & Around the Farm",
      ),
      onLeft: () => {
        if (this.mode instanceof PonyMode) this.mode.selectAgain();
      },
      onRight: () => {
        this.setChoice({
          left: L("Knattecupen", "Junior Cup"),
          right: L("Runt hagen", "Around the Farm"),
          prompt: L("Vänster: Knattecupen · Höger: Runt hagen", "Left: Junior Cup · Right: Around the Farm"),
          onLeft: () => this.enter("knattecupen"),
          onRight: () => this.enter("runt-hagen"),
          onStraightDouble: () => this.enterWorld(),
        });
      },
      onStraightDouble: () => this.enterWorld(),
    });
  }

  private setChoice(choice: ChoiceSpec): void {
    this.choice = choice;
    this.choiceLock = false;
    this.straightAtChoice = false;
    this.input.setChoiceAim(true);
    this.overlay.showChoices({ left: choice.left, right: choice.right, prompt: choice.prompt });
    this.overlay.setHint(choice.prompt ?? t("choice.prompt"));
    this.bus.resetLatch();
  }

  private clearChoice(): void {
    this.choice = null;
    this.choiceLock = false;
    this.straightAtChoice = false;
    this.input.setChoiceAim(false);
    this.overlay.showChoices(null);
  }

  private onImpact(event: ShotImpactEvent): void {
    if (this.building || this.warm) return;
    this.mode?.onImpact(event);
    if (this.inWorldMenu) {
      if (this.menuLock) return;
      this.overlay.flashChoice("pending");
      this.overlay.world?.playImpact?.();
      this.overlay.setHint(L("Träff! Väntar på riktning", "Hit! Waiting for direction"));
      this.audio.whoosh();
      return;
    }
    if (!this.choice || this.choiceLock) return;
    this.overlay.flashChoice("pending");
    this.overlay.setHint(L("Träff! Väntar på riktning", "Hit! Waiting for direction"));
    this.audio.whoosh();
  }

  private onShot(event: ShotEvent): void {
    if (isStartupChoiceOpen()) {
      // the start question takes the swing: left = web, right = HQ
      startupChoiceShot(event);
      return;
    }
    if (this.warm || this.overlay.courseLoadingShown === true) return; // nothing is played under the loading page
    if (this.playerHud.bookOpen) {
      // the sticker book is closed with a swing, and that swing is not played
      this.playerHud.toggleBook(false);
      return;
    }
    if (!this.inWorldMenu && !this.choice && this.mode?.consumeTransitionShot?.()) return;
    // With the Barn profile on, a player whose swing has been measured is played by their own
    // yardstick: their usual swing goes as far as the hardest hitter's at the screen (core/players.ts).
    const measured = event;
    // Dart integrates the real lateral origin directly, including spin and drag.
    if (this.mode?.id !== "dart" && !this.inWorldMenu && !this.choice) event = calibratedShot(event);
    const { seat, count } = this.seats();
    const seatAssist = playerAssistLevel(seat);
    const seatProfile: PlayerProfile = seatAssist >= 3 ? "kids" : "adult";
    const scaled: ShotEvent = { ...applyPlayerProfileToShot(event, seatProfile, personalScaleFor(seat, count)), rawTotalM: event.totalDistance, rawBallSpeedMs: event.ballSpeedMs };
    if (this.inWorldMenu) {
      this.resolveMenuShot({ ...scaled, direction: event.direction, side: event.side });
      return;
    }
    if (this.choice) {
      this.resolveChoice({ ...scaled, direction: event.direction, side: event.side });
      return;
    }
    // In minigames (modes without their own course-engine assist), apply the active seat's direction softening
    const deliveredShot: ShotEvent = !this.mode?.activeSeat && seatAssist !== 1
      ? { ...scaled, direction: scaled.direction * assistProfile(seatAssist).directionKeep }
      : scaled;
    // Club data is shown the same way in every game: the overlay gets the swing first, so whatever
    // stats panel the mode shows carries it; a mode with no panel of its own gets the plain one.
    this.overlay.setShotData?.(measured);
    const shownBefore = this.overlay.statsShown ?? 0;
    this.overlay.notePartyShot?.();
    // The range and Bullseye play the measured swing, so carry and total match the launch monitor.
    const measuredRange = event.source === "hardware" && (this.mode?.id === "driving-range" || this.mode?.id === "bullseye");
    // Robotfältet applies its single, bounded assist to the original flight.
    // Stacking seat power on top would turn small swings into drives.
    this.mode?.onShot((measuredRange || this.mode?.id === "robotfaltet") ? { ...event, rawBallSpeedMs: event.ballSpeedMs } : deliveredShot);
    this.overlay.partyShotDelivered?.();
    // (after the game has taken the swing: a score it shows in that moment still belongs to the swing before)
    this.noteSwingPlayed(seat, event);
    if (!this.mode?.activeSeat && count > 1) {
      this.clearNextPlayerTimer();
      this.nextPlayerTimer = window.setTimeout(() => {
        this.nextPlayerTimer = null;
        this.narrator.say("next-player");
      }, 2400);
    }
    if (this.mode && GENERIC_STATS_MODES.has(this.mode.id) && (this.overlay.statsShown ?? 0) === shownBefore) {
      const launch = launchFromShot(scaled);
      const carry = scaled.totalDistance ?? (launch.ballSpeedMs * launch.ballSpeedMs * Math.sin(2 * Math.max(launch.launchAngle, 0.05))) / 9.81 * 0.72;
      this.overlay.showStats?.({
        shotLabel: L("Slag", "Shot"),
        measured: Boolean(event.ballSpeedMs),
        distanceM: Math.round(carry),
        ballSpeedMs: launch.ballSpeedMs,
        launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      });
    }
  }

  private selectMenuChoice(index: number): void {
    if (!this.started || !this.inWorldMenu || this.menuLock) return;
    const view = this.navigator.view();
    const clamped = Math.max(0, Math.min(view.choices.length - 1, index));
    const chosen = view.choices[clamped];
    if (!chosen) return;
    const pick = this.navigator.onChoice(clamped);
    const side: "left" | "right" = clamped < view.choices.length / 2 ? "left" : "right";
    // A golf course goes straight to its loading page: no moment back in the list of courses first.
    if (pick.type === "game" && this.isHeavy(pick.game) && this.overlay.courseLoadingShown === false) {
      this.audio.choose();
      this.startRegisteredGame(pick.game.id);
      return;
    }
    this.menuLock = true;
    this.choiceLock = true;
    this.overlay.world?.flashChoiceIndex?.(clamped);
    this.overlay.setHint(chosen.name);
    this.audio.choose();
    const token = ++this.menuToken;
    this.clearMenuTimeout();
    this.menuTimer = window.setTimeout(() => {
      this.menuTimer = null;
      if (token !== this.menuToken) return;
      this.applyMenuPick(pick, side);
    }, 180);
  }

  private resolveMenuShot(event: ShotEvent): void {
    if (!this.started || this.menuLock) return;
    const side = event.side ?? sideFromShot(event.direction);
    if (side === "unknown") {
      const pick = this.navigator.onUnknown();
      this.overlay.flashChoice("pending");
      this.overlay.setHint(pick.type === "ignore" ? pick.hint : L("Kunde inte läsa riktningen. Slå igen", "Could not read direction. Swing again"));
      this.audio.retry();
      this.bus.resetLatch();
      return;
    }
    // The golf course list is a list, not two signs: it is played with a cursor. A swing to the left
    // moves on to the next course, a swing to the right picks it (and, in Round Settings, PLAY).
    if (this.overlay.world?.swingGolfSelector?.(side) === true) {
      if (side === "straight") {
        this.overlay.setHint(L("Slå åt vänster för nästa bana, åt höger för att välja", "Swing left for the next course, right to choose"));
        this.audio.retry();
      } else {
        this.audio.choose();
      }
      return;
    }
    const view = this.navigator.view();
    const index = pickChoiceIndexFromShot(event, view.choices.length);
    const chosen = view.choices[index];
    const pick = this.navigator.onChoice(index);
    const dirSide: "left" | "right" = index < view.choices.length / 2 ? "left" : "right";
    this.beginMenuTransition(dirSide, pick, event, dirSide, index, chosen?.name);
  }

  private beginMenuTransition(
    side: "left" | "right",
    pick: MenuPick,
    event?: ShotEvent,
    ballSide: "left" | "right" | "straight" = side,
    choiceIndex?: number,
    explicitLabel?: string,
  ): void {
    if (this.menuLock) return;
    this.menuLock = true;
    this.choiceLock = true;
    if (typeof choiceIndex === "number") {
      this.overlay.world?.flashChoiceIndex?.(choiceIndex);
    } else {
      this.overlay.flashChoice(ballSide === "straight" ? "pending" : side);
    }
    const chosenLabel =
      explicitLabel ??
      (ballSide === "straight"
        ? "Tillbaka"
        : side === "left"
          ? this.choice?.left
          : this.choice?.right);
    if (chosenLabel) this.overlay.setHint(chosenLabel);
    if (typeof choiceIndex === "number" && this.overlay.world?.playShotToCard) {
      this.overlay.world.playShotToCard(choiceIndex, event);
    } else {
      this.overlay.world?.playShot?.(ballSide, event);
    }
    void this.overlay.world?.playLeave?.(side);
    this.audio.choose();
    const token = ++this.menuToken;
    this.clearMenuTimeout();
    this.menuTimer = window.setTimeout(() => {
      this.menuTimer = null;
      if (token !== this.menuToken) return;
      this.applyMenuPick(pick, side);
    }, TRANSITION_MS);
  }

  private applyMenuPick(pick: MenuPick, side: "left" | "right"): void {
    if (pick.type === "stay" || pick.type === "ignore") {
      this.menuLock = false;
      this.showWorldMenu(pick.hint);
      return;
    }
    if (pick.type === "game") {
      this.startRegisteredGame(pick.game.id);
      return;
    }
    if (pick.type === "preview") {
      this.menuLock = false;
      this.showWorldMenu();
      this.overlay.world?.showPreview?.(pick.game.name + L(" · Kommer snart", " · Coming soon"));
      this.overlay.setHint(L("Kommer snart · Slå för att gå tillbaka", "Coming soon · Swing to go back"));
      this.clearPreviewTimer();
      const token = this.menuToken;
      this.previewTimer = window.setTimeout(() => {
        this.previewTimer = null;
        if (token !== this.menuToken) return;
        this.navigator.closePreview();
        this.showWorldMenu();
      }, PREVIEW_MS);
      return;
    }
    this.menuLock = false;
    this.showWorldMenu();
    this.overlay.world?.playEnter?.();
    void side;
  }

  private startRegisteredGame(id: string): void {
    this.clearMenuTimers();
    this.inWorldMenu = false;
    this.menuLock = false;
    this.choice = null;
    const def = WORLD_CATALOG.games[id];
    const mode = def?.mode;
    if (mode) {
      this.launch(mode);
      return;
    }
    this.enterWorld();
  }

  /** Games built as heavily as a golf course: the photoreal ground, trees and sky. They start behind the loading page too. */
  private isHeavy(def: { id: string; group: string } | undefined): boolean {
    return def !== undefined && (def.group === "fantasy-golf" || def.id === "bullseye" || def.id === "horse-day" || def.id === "blockkaos-story");
  }

  /** Start a game: a golf course (or a game as heavy as one) behind its loading page, anything else at once. */
  private launch(mode: ModeId): void {
    const def = WORLD_CATALOG.games[mode];
    // (the page must really be there to show: a headless run has none, and starts the course directly)
    if (def && this.isHeavy(def) && this.overlay.courseLoadingShown === false) this.loadCourse(mode, localizeGame(def).name, def.id);
    else this.enter(mode);
  }

  /**
   * A golf course is started behind a loading page: the page is up before anything is built, the
   * course is built and its first frames are drawn under it (shaders compiled, textures in, pictures
   * loaded), and only then is it taken away — so the course is the next thing seen, and complete.
   */
  private loadCourse(mode: ModeId, name: string, id: string): void {
    const native = isHqHost() && hqDraws(id);
    const story = id === "blockkaos-story";
    const count = story ? 7 : native ? 5 : 3;
    const startStep = story ? 6 : 2;
    const label = (step: number, title: string) => L(`Steg ${step} av ${count} · `, `Step ${step} of ${count} · `) + title;
    dressCourseLoader(native);
    this.overlay.showCourseLoading({
      title: name,
      // The Story play frame includes a reticle and a pickup that look interactive.
      art: story ? getCardArtUrl(id) : getLoadingArtUrl(id, getCourseLookPreset(), getGolfLaunchOptions().startHole),
      fallbackArt: getCardArtUrl(id),
      kicker: courseLoadingKicker(id),
      segments: story ? count : undefined,
      step: L(`Steg 1 av ${count} · Förbereder spelet`, `Step 1 of ${count} · Preparing game`),
      progress: 0,
    });
    this.storyLoad?.abort();
    this.storyLoad = undefined;
    const token = ++this.loadToken;
    this.warm = null;
    // (a moment for the page to be painted before the build holds the browser)
    window.setTimeout(async () => {
      if (token !== this.loadToken) return;
      // the course itself, then its first hole — the page says which, between the two
      this.building = true;
      if (story) {
        const controller = this.storyLoad = new AbortController();
        const labels = [L("Bygger dalen", "Building valley"), L("Reser bergen", "Raising mountains"),
          L("Bygger byn", "Building village"), L("Sammanfogar landskapet", "Assembling terrain")];
        const report = (step: number) => this.overlay.setCourseLoading((step + 1) / count, label(step + 2, labels[step]));
        report(0);
        await prepareStoryTerrain(controller.signal, report);
        if (controller.signal.aborted || token !== this.loadToken) return;
        this.storyLoad = undefined;
      }
      this.enter(mode, false);
      this.overlay.setCourseLoading((startStep - 1) / count, label(startStep, L("Startar spelvärlden", "Starting world")));
      window.setTimeout(() => {
        if (token !== this.loadToken) return;
        this.mode?.start();
        this.resize();
        this.building = false;
        if (isHqHost() && hqDraws(id)) {
          // Keep the loading page up: it goes only once the HQ curtain covers the window (or HQ is
          // not going to draw this hole), so the Three.js course never flashes before Unreal is ready.
          this.warm = null;
          this.overlay.setCourseLoading(2 / 5, L("Steg 3 av 5 · Bygger hålet", "Step 3 of 5 · Building hole"));
          this.hqLoaderHold = performance.now();
        } else {
          this.overlay.setCourseLoading((count - 1) / count, label(count, L("Värmer upp grafiken", "Warming graphics")));
          this.warm = { count, frames: 0, calm: 0, since: performance.now() };
        }
      }, 40);
    }, 60);
  }

  /** One frame of the course drawn under the loading page; the page goes when the frames have settled and nothing is still coming in. */
  private warmFrame(frameMs: number, more: boolean): void {
    const w = this.warm;
    if (!w) return;
    w.frames += 1;
    w.calm = frameMs < 45 ? w.calm + 1 : 0;
    const waited = performance.now() - w.since;
    const pending = terrainLayersPending();
    const detail = pending ? L(`${pending} terränglager kvar`, `${pending} terrain layers left`)
      : this.assetsLoading ? L("Hämtar filer", "Loading files")
      : more ? L("Värmer upp grafiken", "Warming graphics")
      : L(`${Math.min(5,w.calm)}/5 stabila bildrutor`, `${Math.min(5,w.calm)}/5 stable frames`);
    this.overlay.setCourseLoading((w.count - 1) / w.count, L(`Steg ${w.count} av ${w.count} · `, `Step ${w.count} of ${w.count} · `) + detail);
    const settled = w.frames >= 8 && w.calm >= 5 && !this.assetsLoading && terrainLayersPending() === 0 && !more;
    // (a game that warms itself up is given the time it takes, within reason)
    if (settled || waited > (this.mode?.warmUp ? 20000 : 5000)) {
      this.warm = null;
      this.overlay.hideCourseLoading(settled);
    }
  }

  private resolveChoice(event: ShotEvent): void {
    if (!this.choice || this.choiceLock) return;
    const side = event.side ?? sideFromShot(event.direction);
    if (this.choice === this.feedingChoice) {
      if (side === "straight" && this.straightAtFeed) {
        this.audio.choose();
        this.setChoice({
          left: L("Ponnylekar", "Pony games"),
          right: t("common.menu"),
          prompt: L(
            "Vänster: Byt ponny eller fler ponnyspel · Höger: Meny",
            "Left: Switch pony or more pony games · Right: Menu",
          ),
          onLeft: () => this.openPonySubmenu(),
          onRight: () => this.enterWorld(),
          onStraightDouble: () => this.enterWorld(),
        });
        return;
      }
      this.straightAtFeed = side === "straight";
    } else if (this.choice.onStraightDouble) {
      if (side === "straight" && this.straightAtChoice) {
        this.audio.choose();
        const cb = this.choice.onStraightDouble;
        this.straightAtChoice = false;
        cb();
        return;
      }
      this.straightAtChoice = side === "straight";
    }
    if (side === "unknown") {
      this.overlay.flashChoice("pending");
      this.overlay.setHint(L("Kunde inte läsa riktningen. Slå igen", "Could not read direction. Swing again"));
      this.audio.retry();
      this.bus.resetLatch();
      return;
    }
    if (side === "straight") {
      this.overlay.flashChoice("pending");
      this.overlay.setStraightWarn(Boolean(this.choice === this.feedingChoice || this.choice.onStraightDouble));
      this.overlay.setHint(
        this.choice === this.feedingChoice
          ? L("Sikta lite åt sidan för mat. Rakt igen för fler val.", "Aim slightly to the side for treats. Straight again for more options.")
          : this.choice.onStraightDouble
            ? L("Sikta lite åt sidan · Rakt igen för Meny", "Aim slightly to the side · Straight again for Menu")
            : L("Sikta lite åt sidan", "Aim slightly to the side"),
      );
      this.audio.retry();
      this.bus.resetLatch();
      return;
    }
    this.choiceLock = true;
    this.overlay.flashChoice(side);
    this.overlay.setHint(side === "left" ? this.choice.left : this.choice.right);
    this.audio.choose();
    const action = side === "left" ? this.choice.onLeft : this.choice.onRight;
    const selected = this.choice;
    window.setTimeout(() => {
      if (this.choice === selected) action();
    }, 180);
  }

  private choosePony(id: PonyChoice): void {
    this.clearChoice();
    if (this.mode instanceof PonyMode) this.mode.choosePony(id);
  }

  private giveTreat(kind: "apple" | "carrot"): void {
    this.clearChoice();
    if (this.mode instanceof PonyMode) this.mode.giveTreat(kind);
  }

  private restartMode(): void {
    if (!this.mode || this.mode.id === "menu") return;
    this.audio.stopAll?.();
    this.bus.resetLatch();
    this.clearChoice();
    this.overlay.showResults(false);
    this.overlay.showStats?.(null);
    this.overlay.restartParty?.();
    this.mode.restart();
  }

  private toggleFullscreen(): void {
    if (isHqHost()) {
      void toggleHqFullscreen();
      return;
    }
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen();
    else void document.exitFullscreen();
  }

  private loop = (frameTime?: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    this.step(frameTime);
  };

  private step(frameTime?: number): void {
    // The time of the frame being made, as the browser gives it. Frames are shown at even intervals,
    // but this function is called some way into each, never the same way: measured from the call,
    // the time between two frames comes out now shorter, now longer, and everything that moves by
    // the clock (a rolling ball, a following camera) moves unevenly on a screen that shows it evenly.
    const began = performance.now();
    const now = frameTime !== undefined && frameTime > this.last ? frameTime : began;
    const elapsed = Math.max(0, now - this.last) / 1000;
    const dt = Math.min(0.05, elapsed);
    this.last = now;
    if (!this.mode || this.building) return;
    const gates = this.choice || this.inWorldMenu
      ? { ready: true, shot: true }
      : this.started
        ? this.mode.gates()
        : { ready: false, shot: false };
    this.bus.setGates(gates.ready, gates.shot);
    if (gates.shot && !this.inWorldMenu && !this.choice) this.overlay.partyTeeReady?.();
    this.input.update(dt);
    const more = this.warm && !this.assetsLoading && terrainLayersPending() === 0 ? (this.mode.warmUp?.() ?? false) : false;
    const mode = this.mode;
    const cpuArcade = this.softwareGL && !this.warm &&
      (mode.id === "garden-adventure" || mode.id === "robotfaltet" || mode.id === "crystal-front");
    // Preserve the 50 ms simulation step limit on slow, CPU-rendered machines.
    // Bound catch-up after pauses and stop if a callback switches modes.
    const span = cpuArcade && !document.hidden ? Math.min(elapsed, mode.id === "crystal-front" ? 0.5 : 1) : dt;
    // Crystal Front solves its trajectory at 60 Hz. Keep slow draws
    // from advancing that flight further than its aiming probe per step.
    const maxStep = cpuArcade && mode.id === "crystal-front" ? 1 / 60 : 0.05;
    const steps = Math.max(1, Math.ceil(span / maxStep));
    for (let i = 0; i < steps; i++) {
      mode.update(span / steps);
      if (this.mode !== mode || this.building) return;
    }
    if (mode.id === "boss-battle" || mode.id === "crystal-front") {
      const seat = mode.activeSeat?.() ?? activePartySeat();
      this.playerHud.setBallTurn(seat, getRoundSetup().players[seat]?.name ?? "");
    }
    if (!this.warm) this.hq.tick("hqKey" in this.mode ? (this.mode as GameMode & HqSource) : null);
    if (this.hqLoaderHold !== null) {
      const src = "hqKey" in this.mode ? (this.mode as GameMode & HqSource) : null;
      const wantsHq = src !== null && src.hqKey() !== null && !(src.hqOver?.() ?? src.hqFrame().over);
      const covered = this.hq.curtainCovering || (this.hq.showing && document.documentElement.classList.contains("hq-overlay-active"));
      if (!wantsHq || covered || performance.now() - this.hqLoaderHold > 15000) {
        this.hqLoaderHold = null;
        if (this.overlay.courseLoadingShown === true) this.overlay.hideCourseLoading(false);
      }
    }
    // While Unreal HQ draws the course behind the HUD, Three.js does not draw at all.
    const hqPassthrough = document.documentElement.classList.contains("hq-overlay-active");
    if (!this.hq.showing && !hqPassthrough) {
      // Do not queue another expensive software draw behind an unfinished
      // frame. Input, mode updates and overlays continue on every tick.
      const gl = this.softwareGL;
      if (gl && this.drawFence) {
        if (cpuArcade && gl.clientWaitSync(this.drawFence, 0, 0) === gl.TIMEOUT_EXPIRED) return;
        gl.deleteSync(this.drawFence);
        this.drawFence = null;
      }
      this.mode.render(this.renderer);
      if (gl && cpuArcade) {
        this.drawFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      }
    }
    if (this.warm) this.warmFrame(performance.now() - began, more); // (how long this frame took to make)
  }

  private resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, true);
    this.post?.resize(width, height);
    this.mode?.resize(width, height);
  };

  private clearMenuTimeout(): void {
    if (this.menuTimer !== null) {
      window.clearTimeout(this.menuTimer);
      this.menuTimer = null;
    }
  }

  private clearPreviewTimer(): void {
    if (this.previewTimer !== null) {
      window.clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
  }

  private clearMenuTimers(): void {
    this.menuToken += 1;
    this.menuLock = false;
    this.clearMenuTimeout();
    this.clearPreviewTimer();
  }

  private clearNextPlayerTimer(): void {
    if (this.nextPlayerTimer !== null) {
      window.clearTimeout(this.nextPlayerTimer);
      this.nextPlayerTimer = null;
    }
  }

  dispose(): void {
    this.loadToken += 1;
    this.storyLoad?.abort();
    cancelAnimationFrame(this.raf);
    this.clearMenuTimers();
    this.clearNextPlayerTimer();
    this.unsubPartyPoints?.();
    this.unsubPartyPoints = null;
    window.removeEventListener("resize", this.resize);
    if (this.canvasPointerDown) {
      this.renderer.domElement.removeEventListener("pointerdown", this.canvasPointerDown);
      this.canvasPointerDown = null;
    }
    this.audio.stopAll?.();
    this.input.dispose();
    this.hardware.dispose();
    this.hq.dispose();
    this.mode?.dispose();
    this.renderer.renderLists?.dispose?.();
    this.overlay.world.dispose();
    this.overlay.pony.dispose();
    this.post?.dispose();
    if (this.drawFence) this.softwareGL?.deleteSync(this.drawFence);
    this.renderer.dispose();
  }
}

/** The kicker of the course loading page: "HÅL 5 · HÖST" for a golf course (same as the HQ curtain), else what is loading. */
function courseLoadingKicker(id: string): string {
  if (id === "bullseye" || id === "blockkaos-story") return L("LADDAR SPELET", "LOADING THE GAME");
  if (id === "driving-range") return L("LADDAR BANAN", "LOADING THE COURSE");
  const hole = Math.max(1, Math.round(getGolfLaunchOptions().startHole || 1));
  const look = getCourseLookPreset(id === "autumn-ridge" ? "autumn" : "summer");
  const lookName =
    look === "autumn" ? L("HÖST", "AUTUMN")
    : look === "summer" ? L("SOMMAR", "SUMMER")
    : look === "cartoon" ? L("TECKNAT", "CARTOON")
    : L("BLOCK", "BLOCK");
  return `${L("HÅL", "HOLE")} ${hole} · ${lookName}`;
}

/** Give the course loading page the same brand row as the HQ curtain (SWINGWORLD + UNREAL HQ pill in HQ). */
function dressCourseLoader(hq: boolean): void {
  const loader = document.querySelector<HTMLElement>(".course-loader");
  if (!loader) return;
  let brand = loader.querySelector<HTMLElement>(".course-loader-brand");
  if (!brand) {
    brand = document.createElement("div");
    brand.className = "course-loader-brand hq-load-brand";
    brand.innerHTML = '<span class="hq-load-wordmark">SWINGWORLD</span>';
    loader.append(brand);
  }
  const pill = brand.querySelector<HTMLElement>("[data-cl-pill]");
  if (pill) pill.style.display = hq ? "" : "none";
}
