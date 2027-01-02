import { setPartyCount } from "../../../core/party";
import { SKY_TEE_CAMERA, routesFor, onRouteLabel } from "./skyIslands";
import { greenExit, juniorRecovery, sampleShelfRescue, shelfLift, juniorApproachSpeed, juniorPuttSpeed } from "./juniorPace";
import { ridgeCanopy } from "./ridgeStudio";
import { naturalStand } from "./nativeStand";
import { describeLandform } from "./courseLandform";
import { pinMarkerVisible } from "./pinMarker";
import { FlyoverNearHide } from "./flyoverNearHide";
import { buildFlyover, startFlyoverState, skipFlyover, advanceFlyover, flyoverPose, flyoverFade, type FlyoverState } from "./flyoverPath";
import { forgetTerrainClicks, prepareTerrainClicks, terrainClickHits } from "../../shared/clickSurface";
import { smartAimHeading } from "./smartAim";
import { contactTurf, spinFromLaunch, stepVelocity, touchesGround } from "../../../physics/flight";
import { CartoonBlades } from "./cartoonTurf";
import * as THREE from "three";
import { buildFindBoardForGame, type FindBoard } from "../../shared/findBoard";
import { focusCourseLook, getGolfLaunchOptions, getSeason, releaseCourseLook, setSeason, setVisualStyle, type Season, type VisualStyle, setGolfLaunchOptions } from "./golfLaunchOptions";
import { computePlaysLikeDistance, computeWindAccel, generateHoleWind, type GolfWindState } from "./courseWind";
import { RECOVERY_GUIDE, ShotTracer3D, TRACER_PALETTE } from "./shotTracer";
import { HqBallTracer } from "./hqBallTracer";
import { HqPuttGrid } from "./hqPuttGrid";
import { GolfMinimap } from "../../../ui/golfMinimap";
import {
  PreviousHoleResultsState,
  buildHoleOutBanner,
  buildPrevHoleResults,
} from "../holeResultFeedback";
import { AimClickMarker } from "./aimClickMarker";
import { rotateLook, scoutForwardM, scoutRiseM, ZoomCamera, zoomFovDeg, zoomKeyKind } from "./zoomCamera";
import { ZoomCameraHud } from "./zoomCameraHud";
import { getAimChevronTexture } from "./photorealTextures";
import { createRealisticSkyDome, type RealisticSkyDomeHandle } from "./realisticPipeline";
import { RealisticSceneController } from "./realistic/sceneController";
import { classifyShotShape, RoundStats } from "../golfAnalytics";
import { L, getLocale, setLocale } from "../../../i18n/index";
import { realisticView } from "./realistic/viewState";
import { FOLLOW_PRESETS, FollowTracker } from "../../../core/followCamera";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../../core/events";
import { getProfileForgiveness } from "../../../core/playerProfile";
import { getRoundSetup, playerAssistLevel, playerName, playerTeeChoice, resolveTee, strokeCapOverPar } from "./roundSetup";
import { TEE_INFO, type TeeId, type TeeSpot } from "./courseTees";
import { applyAssistToLaunch, assistProfile, getBallDynamics, GRAVITY_SCALE, onBallDynamicsChange, setBallDynamics, steerTowardsPin, type AssistProfile, type BallDynamics } from "./ballDynamics";
import { launchFromShot, type LaunchSource } from "../../../physics/launch";
import { CameraShake, createAaaSceneHandle, type AaaPreset, type AaaSceneHandle } from "../../shared/aaaVisuals";
import { createSkyDome } from "../../../render/sky";
import { createHorizonCylinder, loadArenaTexture } from "../../arena/proArenaAssets";
import { clearDayHaze, hazedVista, hazeForLook, heightForLook, mistyHole, turnsForVista, vistaForLook, type VistaHaze } from "./drawnVista";
import { createRealGolfBall, fitGolfBallToView } from "../../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../../types";
import { FantasyFxSystem } from "../fantasyFx";
import { type ShotOptionChoice, CAMERA_VIEWS, FantasyHud, type BallAction, type CameraView, type FantasyWorldTheme, type RoundOptions, type ShotTelemetryData } from "../fantasyHud";
import { commentOnShot, getCommentaryMode, setCommentaryMode } from "./commentator";

/** The index of the free view among the camera views. */
const FREE_VIEW = CAMERA_VIEWS.indexOf("free");
import {
  advanceFantasyHole,
  advanceToNextPlayer,
  createFantasySession,
  handicapStrokes,
  getActivePlayer,
  getPlayerToPar,
  getPlayerTotalStrokes,
  recordGolfHoleScore,
  selectFantasyHole,
  setFantasyPlayerCount,
  type FantasySession,
} from "../fantasyMultiplayer";
import { buildCourseFoliage, type BuiltCourseFoliage } from "./courseFoliage";
import { newTreeShot, TreeField, treeShotSeed, type TreeHit, type TreeShot } from "./treeObstacles";
import { holeLine, newFormatState, resizeFormatState, roundLine, scoreHole, type FormatState } from "./golfFormats";
import { takeBall } from "../../../core/players";
import { applySpecialBallToShot, specialBall, type SpecialBall } from "../../../core/specialBalls";
import { buildCourseTerrain, CourseField, getRealisticGroundData, type BuiltCourseTerrain } from "./courseTerrain";
import { COURSE_PALETTES, getEffectivePalette, type CourseSurface, type CourseThemeId, type GolfHoleSpec } from "./courseTypes";
import { planeMeshGround, PuttingGrid } from "./puttingGrid";
import { buildHqHole, type HqFrame, type HqSource, type HqTeeMarker } from "./hq/hqHole";
import { distanceToSegment2D, formatPinBeacon, resolvePointerFallback } from "./pointerTarget";
import { hqDraws } from "../../../core/hq";
import { puttPaceMs, puttPlaysLikeM, readPutt, surveyGreen, type GreenSurvey, type PuttRead } from "./puttingRead";

export type FantasyCourseConfig = {
  id: CourseThemeId;
  aaaPreset: AaaPreset;
  hudTheme: FantasyWorldTheme;
  holes: GolfHoleSpec[];
  gravityScale?: number; // 0.30 for Space Hop, 1.0 default
  waterSkipEnabled?: boolean; // true for Pirate Island
  ballColor?: number;
};

type PlayerLie = {
  pos: THREE.Vector3;
  strokes: number;
  holed: boolean;
  bonusPoints: number;
};

const BASE_GRAVITY = 9.81;
/** The length of one step of a ball's flight and run (s). */
const FLIGHT_STEP = 1 / 240;
/**
 * How far above the height field the simulation carries the ball (m). The drawn ball is a real one,
 * far smaller than that: it is set down from there until it rests on the turf.
 */
const BALL_CARRY_M = 0.15;
/** The eye of a player standing on the tee, over its turf (m), and the most it is raised to see over the land ahead. */
const TEE_EYE_M = 1.7;
const TEE_EYE_MAX_M = 2.3;
/** The same where the tee stands high up on something: its own edge hides the hole from an eye any lower. */
const HIGH_TEE_EYE_MAX_M = 4.4;
const HIGH_TEE_BACK_M = 6.6;

/** The dashed line from the ball along the aim: this many points, 2.2 m apart. */
const AIM_LINE_POINTS = 15;

/**
 * Once the ball has stopped its tracer stays this long (s), then goes over this long (s). The view
 * has moved on to the next shot by then: the line is for watching the ball fly, and it lay across
 * the next shot's picture for four and a half seconds.
 */
const TRACER_STAYS_S = 0.7;
const TRACER_GOES_S = 0.8;

export class FantasyCourseMode implements GameMode, HqSource {
  readonly id: CourseThemeId | "wind-gate";
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly ctx: ModeContext;
  private readonly cfg: FantasyCourseConfig;
  private readonly aaa: AaaSceneHandle;
  private readonly fx: FantasyFxSystem;
  private readonly hud: FantasyHud;
  private readonly shake = new CameraShake();
  private readonly follow = new FollowTracker(FOLLOW_PRESETS.course);

  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly skyDome: THREE.Mesh;
  private readonly realisticSky: RealisticSkyDomeHandle;
  private readonly realistic: RealisticSceneController;
  // Round statistics (fairways, greens, putts) and a one-shot mulligan
  private readonly roundStats = new RoundStats();
  private statsEl: HTMLDivElement | null = null;
  private mulligan: { player: number; hole: number; pos: THREE.Vector3; strokes: number; bonus: number; shotsTaken: number; score: number } | null = null;
  private shotStartSurface: CourseSurface = "tee";
  /** The shot in flight ended in a drop (water, out of bounds): its call-out has said so, the commentator stays quiet. */
  private shotDropped = false;
  /** The shot being played is one aimed at a spot (see shootAt). */
  private exactShot = false;
  /** The shot in flight is a putt: it rolls from the first centimetre. */
  private shotPutt = false;
  private juniorChange?: number;
  private guardGreen = false;
  /** Frame time not yet turned into steps of the flight. */
  private flightStepLeft = 0;
  private shotLaunchDirDeg = 0;
  private shotLaunchDeg = 0;
  /** Blades of grass round the ball in the drawn look. */
  private readonly blades = new CartoonBlades();
  /** Spin of the ball in flight, rad/s (see physics/flight.ts). */
  private ballSpin = { x: 0, y: 0, z: 0 };
  private flightAcc = { x: 0, y: 0, z: 0 };
  private shotBackspinRpm = 0;
  private shotClub: { speedMph?: number; pathDeg?: number; faceDeg?: number; ballMs?: number } = {};
  /** Extra launch-monitor figures of the shot under way (when the monitor reports them). */
  private shotLm: { spinAxisDeg?: number; attackAngleDeg?: number; carryM?: number; totalM?: number; dynamicLoftDeg?: number } = {};
  /** Landing angle at the first touchdown (deg), undefined until the ball lands. */
  private shotDescentDeg: number | undefined = undefined;
  /** Speed the ball actually left with (m/s, after lie factor, Kids boost and the minimum pace). */
  private shotLaunchSpeedMs = 0;
  private shotSidespinRpm = 0;
  private shotLieFactor = 1.0;
  private cameraPresetIdx = 0;
  /**
   * The free view (the fifth camera): the player turns the camera round the ball by dragging and
   * moves it in and out with the wheel. Kept from shot to shot, so the view chosen stays chosen.
   */
  private readonly freeCam = { yaw: 0, pitch: 0.32, dist: 20, ref: 0 };
  private freeDrag: { x: number; y: number; moved: boolean; down: PointerEvent } | null = null;
  /** Forgiveness the shot in flight was struck with (levels can differ between players). */
  private shotAssist: AssistProfile = assistProfile(1);
  /** Running hole flyover (key O): seconds elapsed, length, and how long the last frame has been held. */
  private flyover: FlyoverState | null = null;
  private flyoverReturn: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  /** Vegetation close to the flyover camera, hidden while it runs and put back afterwards. */
  private flyoverHide = new FlyoverNearHide();
  private flySight = new THREE.Vector3();
  private fadeRelease = 0;
  private fadeShown = 0;

  /** Current fade 0..1; a shot that interrupts a fade lets the rest of it clear softly. */
  private currentFade(): number {
    return this.flyover ? flyoverFade(this.flyover) : this.fadeRelease;
  }
  /** Zoom & scouting camera (+ / -): steps, eased factor. */
  private readonly zoomCam = new ZoomCamera();
  private zoomHud: ZoomCameraHud | null = null;
  /** The ordinary view's pose and field of view, before the zoom camera moved in. */
  private readonly zoomBasePos = new THREE.Vector3();
  private readonly zoomBaseLook = new THREE.Vector3();
  private zoomBaseFov = 50;
  private zoomApplied = false;
  private zoomWheelAcc = 0;
  /** Explorer free-look in camera mode: a drag on the 3D view, and the look keys held down. */
  private zoomDrag: { x: number; y: number; moved: boolean; down: PointerEvent } | null = null;
  private readonly zoomLookKeys = new Set<string>();
  private zoomCursorSaved: string | null = null;
  private mulligansTaken = 0;
  /**
   * Shot Options / Slagval: the state right before the last shot of the hole, kept until the next
   * shot, the next hole or a choice in the card, so any shot can be replayed or dropped afterwards.
   */
  private shotOptions: {
    player: number;
    hole: number;
    pos: THREE.Vector3;
    strokes: number;
    bonus: number;
    shotsTaken: number;
    score: number;
    aimHeading: number;
    /** Where the shot left the ball (the drop spot after water / OB). */
    resultPos: THREE.Vector3;
    hazard: "water" | "ob" | null;
    /** Water / OB: the standard drop is placed but its penalty waits for the player's choice. */
    pending: boolean;
    /** Multiplayer: the turn stayed with the player who found the hazard until they choose. */
    turnHeld: boolean;
  } | null = null;
  /** The shot in flight found water or went out of bounds. */
  private shotHazard: "water" | "ob" | null = null;
  private unsubDynamics: (() => void) | null = null;
  private readonly sunDirVec = new THREE.Vector3(0.58, 0.44, 0.44).normalize();
  private visualStyle: VisualStyle;
  private readonly horizonPanorama: THREE.Mesh;
  private readonly vistaHaze: VistaHaze;
  /** Which way the far scenery is turned on this hole: the side of the picture shown, and where the hole points. */
  private vistaSide = 1;
  private vistaAim = 0;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly ballMesh: THREE.Mesh;
  private readonly trailLine: THREE.Line;
  private readonly tracer: ShotTracer3D;
  private readonly hqTracer = new HqBallTracer();
  private readonly hqPuttGrid = new HqPuttGrid();
  private readonly minimap: GolfMinimap;
  private readonly trailPts: THREE.Vector3[] = [];
  private readonly aimLine: THREE.Line;
  private readonly aimChevronMesh: THREE.Mesh;
  /**
   * The putting view (ball at your feet, hole ahead): with the ball on the green the camera comes down behind it, a
   * grid lies on the green with beads running the way it falls, and the putt's length, climb and
   * line are read out. The green is surveyed the first time a ball lies on it (puttingRead.ts).
   */
  private readonly puttGrid = new PuttingGrid();
  private greenSurvey: GreenSurvey | null = null;
  /** The look's terrain the grid lies on: each look draws the ground with a mesh of its own. */
  private puttGridOn: BuiltCourseTerrain | null = null;
  private putting = false;
  /** The read of the putt at hand, for the players who are given one (not on the Pro level). */
  private puttRead: PuttRead | null = null;
  /** The grid can be switched off (key G); the putting camera and the read-out stay. */
  private greenGridOn = true;
  /** When the hole's green is surveyed ahead of the first putt (a moment after the hole is loaded). */
  private surveyDue = Number.POSITIVE_INFINITY;
  private readonly ballDraw = new THREE.Vector3();
  private readonly camChase = new THREE.Vector3();
  private readonly camDesired = new THREE.Vector3();

  private session: FantasySession;
  private field: CourseField;
  private findBoard: FindBoard | null = null;
  private builtTerrain: BuiltCourseTerrain | null = null;
  private builtFoliage: BuiltCourseFoliage | null = null;
  /** The trees of the look being shown, as a ball meets them; null where the look's trees are not measured. */
  private treeField: TreeField | null = null;
  private readonly blockFrom = new THREE.Vector3();
  private burstId = 0;
  private burstAt = -Infinity;
  private blockBurst?: { id: number; kind: string; at: number[]; speed: number };
  private burst(kind: string): void {
    if (this.visualStyle !== "block" || this.elapsed - this.burstAt < .14 ||
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    this.burstAt = this.elapsed;
    this.blockBurst = { id: ++this.burstId, kind, at: this.ballPos.toArray(), speed: this.ballVel.length() };
  }

  /** Only solid trees in non-Block styles apply an impulse. */
  private shotTrees: TreeShot | null = null;
  /** The special ball in flight (core/specialBalls.ts), and whether a Sticky one has landed. */
  private shotBall: SpecialBall | null = null;
  /** Skins or hole play for the round being played (golfFormats.ts), and the round it belongs to. */
  private formatState: FormatState | null = null;
  private formatOf: FantasySession | null = null;
  private shotStuck = false;

  private playerLies: PlayerLie[] = [];
  private readonly parkedLies = new Map<number, PlayerLie>();
  private readonly parkedWins = new Map<number, number>();
  private ballPos = new THREE.Vector3();
  private ballVel = new THREE.Vector3();
  private rescue: { from: THREE.Vector3; to: THREE.Vector3; shelfLift?: number; elapsed: number; duration: number } | null = null;
  private safeDropPos = new THREE.Vector3();
  private inFlight = false;
  private flightTime = 0;
  private settleTimer = 0;
  private nextHoleTimer = 0;
  private readonly prevHoleResults = new PreviousHoleResultsState();
  /** Set while the next hole is loaded because the previous one was played out. */
  private advancingAfterHole = false;
  private waterSkips = 0;
  private aimHeading = 0;
  private elapsed = 0;
  private shotBonusPoints = 0;
  private wind: GolfWindState = { mode: "calm", speedMs: 0, dirRad: 0 };
  private gimmeDistanceM = 3.0;
  private aimTarget: { x: number; z: number } | null = null;
  /** Temporary animated confirmation reticle + distance at the spot the player clicked to aim. */
  private readonly aimClick = new AimClickMarker();
  private tracerFadeTimer = 0;
  private shotStartPos = new THREE.Vector3();
  private shotBallSpeedMs = 0;
  private shotPeakY = 0;
  private shotCarryRecorded = false;
  private shotCarryM = 0;
  private shotOfflineM = 0;
  private liveTelemetryTimer = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly tmpNormal = new THREE.Vector3();
  private readonly camTargetPos = new THREE.Vector3();
  private readonly camLookAt = new THREE.Vector3();
  private readonly camCurrentLook = new THREE.Vector3();

  constructor(ctx: ModeContext, cfg: FantasyCourseConfig) {
    this.ctx = ctx;
    this.cfg = cfg;
    this.id = cfg.holes[0]?.skyIslands ? "wind-gate" : cfg.id;

    this.scene = new THREE.Scene();
    const palette = COURSE_PALETTES[cfg.id];
    // Crisp Blockkaos-style linear fog: zero foreground haze, vivid contrast from tee to green!
    this.scene.fog = new THREE.Fog(palette.fogColor, palette.fogNear, palette.fogFar);

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / Math.max(1, window.innerHeight), 0.25, 780);
    this.aaa = createAaaSceneHandle(this.scene, cfg.aaaPreset);

    // The sky extends above the distant scenery when following a high shot.
    this.skyDome = createSkyDome(palette.skyTop, palette.skyHorizon, palette.skyBottom);
    this.skyDome.visible = false;
    // the course opens in its own look (COURSE_DEFAULT_LOOK), or the one just picked for it in the menu
    focusCourseLook(this.id);
    this.visualStyle = getGolfLaunchOptions().visualStyle;
    this.scene.add(this.skyDome);

    // Next-gen Realistic mode atmospheric Rayleigh/Mie cumulus sky dome
    this.realisticSky = createRealisticSkyDome(520);
    this.realisticSky.mesh.visible = false;
    this.scene.add(this.realisticSky.mesh);

    // Four mirrored quarter turns. The shoreline in the artwork is 30% above its base.
    this.horizonPanorama = createHorizonCylinder({
      url: palette.horizonUrl,
      radius: 600,
      height: 480,
      bottomY: -144,
      repeatX: 4,
      fallbackColor: palette.fogColor,
      fog: false,
    });
    const vista = this.horizonPanorama.material as THREE.MeshBasicMaterial;
    vista.toneMapped = false;
    vista.depthWrite = false;
    vista.transparent = true;
    // Kept behind even the longest holes, its rim feathered into the sky, and in the look's own haze.
    this.vistaHaze = hazedVista(vista);
    this.scene.add(this.horizonPanorama);

    // Enable crisp real-time directional sun shadows
    if (ctx.renderer?.shadowMap) {
      ctx.renderer.shadowMap.enabled = true;
      ctx.renderer.shadowMap.type = THREE.PCFShadowMap; // (three r188 has no soft PCF: asking for it only logs a warning and gives this)
    }

    this.hemiLight = new THREE.HemisphereLight(palette.hemiSky, palette.hemiGround, palette.hemiIntensity);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(palette.sunColor, palette.sunIntensity);
    this.sunLight.position.set(62, 72, 46);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 270;
    this.sunLight.shadow.camera.left = -78;
    this.sunLight.shadow.camera.right = 78;
    this.sunLight.shadow.camera.top = 82;
    this.sunLight.shadow.camera.bottom = -82;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Crisp cool rim/back light for sculptural 3D separation on trees, castles & characters
    this.rimLight = new THREE.DirectionalLight(cfg.id === "space-hop" ? 0x60a5fa : 0xdbeafe, cfg.id === "space-hop" ? 0.85 : 0.55);
    this.rimLight.position.set(-55, 42, -60);
    this.scene.add(this.rimLight);

    this.realistic = new RealisticSceneController(this.scene, this.camera);

    this.fx = new FantasyFxSystem(this.scene);

    // Golf ball mesh: a real ball at its real size (sized for the camera each frame in placeBallMesh)
    this.ballMesh = createRealGolfBall();
    this.ballMesh.castShadow = true;
    this.ballMesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.castShadow = true;
    });
    this.scene.add(this.ballMesh);

    // Shot tracer arc line
    const trailGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const trailMat = new THREE.LineBasicMaterial({
      color: cfg.ballColor ?? 0xfef08a,
      transparent: true,
      opacity: 0.85,
    });
    this.trailLine = new THREE.Line(trailGeo, trailMat);
    this.trailLine.frustumCulled = false;
    this.trailLine.visible = false;
    this.scene.add(this.trailLine);
    this.tracer = new ShotTracer3D(cfg.ballColor ?? TRACER_PALETTE[0]);
    this.scene.add(this.tracer.group);
    this.minimap = new GolfMinimap((wx, wz) => {
      if (this.inFlight) return;
      if (Math.hypot(wx - this.ballPos.x, wz - this.ballPos.z) > 2.5) {
        this.aimTarget = { x: wx, z: wz };
        this.aimHeading = Math.atan2(wx - this.ballPos.x, -(wz - this.ballPos.z));
        this.updateAimLine();
        this.syncCameraToAim();
        this.updateTelemetry();
        this.showAimClick(wx, this.field.sampleHeight(wx, wz), wz);
      }
    });

    // translucent white chevron aim arrows (<<< ● >>>) flat on the turf beside the ball
    const chevGeo = new THREE.PlaneGeometry(2.6, 0.65);
    chevGeo.rotateX(-Math.PI / 2);
    const chevTex = getAimChevronTexture();
    const chevMat = new THREE.MeshBasicMaterial({
      map: chevTex ?? undefined,
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.aimChevronMesh = new THREE.Mesh(chevGeo, chevMat);
    this.aimChevronMesh.renderOrder = 8;
    this.scene.add(this.aimChevronMesh);

    // Subtle fairway aim indicator
    // (room for every point of the line from the start: three no longer grows a geometry in
    // setFromPoints, so one born with two points stayed a two-metre stub at the ball)
    const aimGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: AIM_LINE_POINTS }, () => new THREE.Vector3()));
    const aimMat = new THREE.LineDashedMaterial({
      color: 0xffffff,
      dashSize: 1.2,
      gapSize: 0.9,
      transparent: true,
      opacity: 0.8,
    });
    this.aimLine = new THREE.Line(aimGeo, aimMat);
    this.aimLine.frustumCulled = false;
    this.scene.add(this.aimLine);
    this.scene.add(this.puttGrid.group);

    this.session = createFantasySession(1, cfg.holes.length);
    this.field = new CourseField(cfg.holes[0], cfg.id);

    // What the players have found in this course's world (the safari book on the animal courses, the
    // stable on the horse course ...), on a board beside the fairway; a course outside the worlds has none
    this.findBoard = buildFindBoardForGame(cfg.id, { width: 3.4, seats: () => this.session.players.length });
    if (this.findBoard) this.scene.add(this.findBoard.group);

    this.hud = new FantasyHud(cfg.hudTheme, cfg.holes, {
      holeLengthM: (idx) => this.holeLengthM(idx),
      onSelectHole: (idx) => this.loadHole(idx),
      onNextHole: () => this.goToNextHole(),
      canEditPlayers: count => this.canEditPlayers(count),
      onSetPlayerCount: (count) => {
        this.resizeRound(count);
      },
      onNextPlayer: () => {
        if (!this.canEditPlayers(this.session.players.length) || this.shotOptions?.turnHeld) return;
        const previous = this.session.activePlayerIndex;
        advanceToNextPlayer(this.session, this.playerLies);
        if (previous === this.session.activePlayerIndex) return;
        this.syncBallToActivePlayer(true);
        this.hud.sync(this.session);
        this.hud.showTurnBanner(this.session);
      },
      onRestart: () => this.restart(),
      // back to the list of courses, through the same door as the back key (it asks before a round is thrown away)
      onExitMenu: () => (this.ctx.leave ? this.ctx.leave() : this.ctx.enterWorld()),
      onMulligan: () => this.takeMulligan(),
      onShotOption: (choice) => this.applyShotOption(choice),
      onRangeMode: cfg.id === "robot-golf" ? () => this.ctx.switchMode("train") : undefined,
      onSetVisualStyle: (style) => this.switchVisualStyle(style),
      onSetSeason: (season) => this.switchSeason(season),
      onNudgeAim: (dir) => this.nudgeAim(dir),
      onAimToPin: () => this.resetAimToPin(),
      onCycleCamera: () => this.cycleCameraView(),
      onSetCameraView: (view) => this.setCameraView(view),
      onSetRoundOption: (patch) => this.setRoundOption(patch),
      onFlyover: () => this.toggleFlyover(),
      onToggleGreenGrid: () => this.toggleGreenGrid(),
      onBallAction: (action) => this.ballAction(action),
      onSetBallDynamics: (patch) => setBallDynamics(patch),
      onToggleHandedness: (idx) => this.toggleHandedness(idx),
    });
    this.hud.setHandedness(this.handednessOf(this.session.activePlayerIndex));
    this.hud.setBallDynamics(getBallDynamics());
    this.unsubDynamics = onBallDynamicsChange((d: BallDynamics) => this.hud.setBallDynamics(d));
    this.hud.setVisualStyle(this.visualStyle);
    this.hud.setSeason(getSeason(this.defaultSeason()));
    this.applyEnvironmentForVisualStyle();
  }

  start(): void {
    this.ctx.renderer?.domElement.addEventListener("wheel", this.onFreeWheel, { passive: false });
    window.addEventListener("keydown", this.onZoomKeyDown, true);
    window.addEventListener("wheel", this.onZoomWheel, { passive: false, capture: true });
    this.zoomHud = new ZoomCameraHud({
      onIn: () => this.zoomStep(1),
      onOut: () => this.zoomStep(-1),
      onClose: () => this.closeZoomCamera(),
      onCenter: () => this.recenterZoomLook(),
    });
    window.addEventListener("keyup", this.onZoomKeyUp, true);
    window.addEventListener("blur", this.onZoomLookRelease);
    document.addEventListener("visibilitychange", this.onZoomLookRelease);
    this.ctx.showStats(null);
    this.ctx.showResults(false);
    focusCourseLook(this.id);
    const launchOpts = getGolfLaunchOptions();
    // a course with one look of its own keeps it; the others open in theirs, not in the last one played
    const desiredStyle = launchOpts.visualStyle;
    this.visualStyle = desiredStyle;
    this.hud.setVisualStyle(desiredStyle);
    this.hud.setSeason(getSeason(this.defaultSeason()));
    this.hud.setRoundOptions(this.roundOptions());
    this.applyEnvironmentForVisualStyle();
    this.parkedWins.clear();
    this.session = createFantasySession(launchOpts.playerCount, this.cfg.holes.length);
    this.applyRoster();
    const startIdx = Math.max(0, Math.min(this.cfg.holes.length - 1, launchOpts.startHole - 1));
    this.session.currentHole = startIdx;
    this.loadHole(startIdx);
    this.hud.showTurnBanner(this.session);
  }

  restart(): void {
    this.prevHoleResults.reset();
    this.hud.hidePreviousHoleResults();
    this.hud.hideHoleOutBanner();
    const count = this.session.players.length;
    this.parkedWins.clear();
    this.session = createFantasySession(count, this.cfg.holes.length);
    this.applyRoster();
    this.roundStats.reset();
    this.mulligan = null;
    this.mulligansTaken = 0;
    this.hud.setMulliganCount(0);
    this.loadHole(0);
    this.hud.showTurnBanner(this.session);
    this.renderRoundStats();
  }

  /**
   * The haze of the drawn looks was set for holes of 150–250 m. On a full-size hole it has to stand
   * further off, or the green and the landmark behind it are lost in white from the tee.
   */
  private fitFogToHole(): void {
    const fog = this.scene.fog;
    if (!(fog instanceof THREE.Fog) || !this.field) return;
    const pal = getEffectivePalette(this.cfg.id, this.visualStyle);
    const k = Math.min(2.1, Math.max(1, this.field.hole.distanceM / 230));
    fog.near = pal.fogNear * k;
    fog.far = Math.min(770, pal.fogFar * k);
    // That is a hole in mist, and a hole here and there is. Most are played on a clear day:
    // the haze begins behind the green (drawnVista.ts).
    if (!mistyHole(this.cfg.id, this.field.hole.holeNumber)) {
      const clear = clearDayHaze(fog.near, fog.far, this.field.hole.distanceM, 770);
      fog.near = clear.near;
      fog.far = clear.far;
    }
  }

  private applyEnvironmentForVisualStyle(): void {
    const isReal = this.visualStyle === "realistic";
    const pal = getEffectivePalette(this.cfg.id, this.visualStyle);
    this.scene.fog = new THREE.Fog(pal.fogColor, pal.fogNear, pal.fogFar);
    this.fitFogToHole();
    this.skyDome.visible = !isReal;
    // Realistic uses the photographic HDRI dome owned by the realistic scene controller
    this.realisticSky.mesh.visible = false;
    const landscape = this.horizonPanorama.material as THREE.MeshBasicMaterial;
    const hour = getRoundSetup().timeOfDay;
    const autumn = this.cfg.id === "autumn-ridge";
    // Autumn Ridge already has three rings of 3D wooded hills. Preserve the open HDR sky above them.
    this.horizonPanorama.visible = !(isReal && autumn);
    landscape.opacity = !isReal ? 1 : hour === "soft" ? 0.64 : 0.78;
    landscape.color.setHex(isReal && hour === "afternoon" ? 0xfff6ea : 0xffffff);
    this.horizonPanorama.scale.y = isReal ? 0.62 : 0.85;
    this.showVista();

    this.hemiLight.color.setHex(pal.hemiSky);
    this.hemiLight.groundColor.setHex(pal.hemiGround);
    this.hemiLight.intensity = pal.hemiIntensity;

    this.sunLight.color.setHex(pal.sunColor);
    this.sunLight.intensity = pal.sunIntensity;

    this.rimLight.color.setHex(isReal ? 0xd0e2f5 : this.cfg.id === "space-hop" ? 0x60a5fa : 0xdbeafe);
    this.rimLight.intensity = isReal ? 0.42 : this.cfg.id === "space-hop" ? 0.85 : 0.55;

    if (this.ctx.renderer) {
      this.ctx.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.ctx.renderer.toneMappingExposure = isReal ? 1.04 : 1.08;
    }
    // Photoreal renderer: HDRI image based lighting, cascaded sun shadows and its own HDR post chain
    this.realistic.setTheme(this.cfg.id);
    this.realistic.setTimeOfDay(getRoundSetup().timeOfDay);
    this.realistic.setEnabled(isReal, [this.hemiLight, this.sunLight, this.rimLight]);
  }

  /** Natural season of this course when the player has not picked one. */
  private defaultSeason(): Season {
    return this.cfg.id === "autumn-ridge" ? "autumn" : "summer";
  }

  /** Change the season of the Realistic renderer (visual only: score, lie and physics are untouched). */
  public switchSeason(season: Season): void {
    this.closeZoomCamera();
    if (getSeason(this.defaultSeason()) === season) {
      this.hud.setSeason(season);
      return;
    }
    setSeason(season);
    this.hud.setSeason(season);
    // (the season is part of the Realistic look: that one is built afresh)
    this.dropLook("realistic");
    if (this.visualStyle === "realistic") this.rebuildHoleVisuals();
  }

  public switchVisualStyle(style: VisualStyle): void {
    this.closeZoomCamera();
    if (this.visualStyle === style) return;
    // from now on the look just left is kept ready on every hole, so switching back is instant
    this.finishBlockView();
    this.warmStyle = this.visualStyle;
    this.visualStyle = style;
    setVisualStyle(style);
    this.hud.setVisualStyle(style);
    this.hud.setSeason(getSeason(this.defaultSeason()));
    this.applyEnvironmentForVisualStyle();
    this.rebuildHoleVisuals();
    this.beginBlockView();
  }

  /**
   * The hole as drawn in each look that has been built for it. Switching look shows another entry
   * instead of building the hole again (that took half a second for the Realistic look, every
   * time); the look last switched away from is also built ahead on each new hole.
   */
  private looks = new Map<VisualStyle, { terrain: BuiltCourseTerrain; foliage: BuiltCourseFoliage }>();
  private warmStyle: VisualStyle | null = null;
  private warmAt = Number.POSITIVE_INFINITY;

  private buildLook(style: VisualStyle): { terrain: BuiltCourseTerrain; foliage: BuiltCourseFoliage } {
    const terrain = buildCourseTerrain(this.field, this.gimmeDistanceM, style);
    this.scene.add(terrain.group);
    const foliage = buildCourseFoliage(this.field, style);
    if (this.field.ridgeStudy && style === "realistic" && foliage.obstacles) {
      foliage.obstacles = naturalStand(foliage.obstacles).concat(ridgeCanopy);
    }
    this.scene.add(foliage.group);
    const look = { terrain, foliage };
    this.looks.set(style, look);
    return look;
  }

  /** Prepare click picking from the finished terrain of the current hole; a later hole ignores this callback. */
  private queueTerrainClicks(): void {
    if (typeof window === "undefined" || typeof window.requestIdleCallback !== "function") return;
    const terrain = this.builtTerrain;
    const field = this.field;
    if (!terrain) return;
    window.requestIdleCallback(() => {
      if (this.builtTerrain === terrain && this.field === field) prepareTerrainClicks(terrain.terrainMesh);
    }, { timeout: 1500 });
  }

  private dropLook(style: VisualStyle): void {
    const look = this.looks.get(style);
    if (!look) return;
    forgetTerrainClicks(look.terrain.terrainMesh);
    this.scene.remove(look.terrain.group);
    this.scene.remove(look.foliage.group);
    look.terrain.dispose();
    look.foliage.dispose();
    this.looks.delete(style);
    if (this.builtTerrain === look.terrain) this.builtTerrain = null;
    if (this.builtFoliage === look.foliage) {
      this.builtFoliage = null;
      this.treeField = null;
    }
  }

  private dropAllLooks(): void {
    for (const style of [...this.looks.keys()]) this.dropLook(style);
    this.builtTerrain = null;
    this.builtFoliage = null;
    this.treeField = null;
  }

  /** Show the hole in the current look, building it if it has not been built (or `fresh` asks for it). */
  private rebuildHoleVisuals(fresh = false): void {
    // Only the hole's visuals change: score, strokes and the ball's lie stay as they are
    if (fresh) this.dropLook(this.visualStyle);
    const look = this.looks.get(this.visualStyle) ?? this.buildLook(this.visualStyle);
    for (const [style, other] of this.looks) {
      const on = style === this.visualStyle;
      other.terrain.group.visible = on;
      other.foliage.group.visible = on;
    }
    this.builtTerrain = look.terrain;
    this.builtFoliage = look.foliage;
    this.queueTerrainClicks();
    this.treeField = look.foliage.obstacles?.length ? new TreeField(look.foliage.obstacles, (x, z) => this.field.sampleHeight(x, z)) : null;
    this.minimap.setTrees(this.builtFoliage.trees);
    this.refreshBlades();
    this.placeFindBoard();
    this.placeForwardMarkers();
    const hole = this.field.hole;
    this.positionSunForVisualStyle(
      (hole.teePos[0] + hole.greenPos[0]) * 0.5,
      (hole.teePos[1] + hole.greenPos[1]) * 0.5,
      hole.greenElevation,
    );
    this.updateTelemetry();
  }

  /** In the drawn look real blades of grass stand round the ball; the other looks have their own turf. */
  private refreshBlades(): void {
    if (this.visualStyle !== "cartoon" || !this.field) {
      this.blades.clear();
      return;
    }
    if (!this.blades.group.parent) this.scene.add(this.blades.group);
    const pal = getEffectivePalette(this.cfg.id, this.visualStyle);
    const lin = (c: readonly number[]): [number, number, number] => [Math.pow(c[0], 2.2), Math.pow(c[1], 2.2), Math.pow(c[2], 2.2)];
    this.blades.rebuild(this.field, this.ballPos.x, this.ballPos.z, this.aimHeading, { rough: lin(pal.roughLight), fairway: lin(pal.fairwayLight) });
  }

  /** Build the look the player switches to and from ahead of time, hidden, and compile its shaders. */
  private warmOtherLook(): void {
    this.warmAt = Number.POSITIVE_INFINITY;
    const style = this.warmStyle;
    if (!style || style === this.visualStyle || this.looks.has(style)) return;
    const look = this.buildLook(style);
    try {
      this.ctx.renderer.compile(this.scene, this.camera);
    } catch {
      // compiling ahead is only a head start
    }
    look.terrain.group.visible = false;
    look.foliage.group.visible = false;
  }

  private positionSunForVisualStyle(midX: number, midZ: number, targetY: number): void {
    const isReal = this.visualStyle === "realistic";
    const desiredShadowSize = isReal ? 4096 : 2048;
    if (this.sunLight.shadow.mapSize.width !== desiredShadowSize) {
      this.sunLight.shadow.mapSize.set(desiredShadowSize, desiredShadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    if (isReal && this.field) {
      // Crisp late-morning 3/4 cross-lighting (~48 deg off tee line, ~29 deg elev) with 4096x4096 shadows
      const az = this.field.teeHeading + 0.84;
      const horiz = 104;
      const sx = Math.sin(az) * horiz;
      const sy = 56;
      const sz = Math.cos(az) * horiz;
      this.sunLight.position.set(midX + sx, sy, midZ + sz);
      this.realistic.setSunFromHeading(this.field.teeHeading);
      this.sunDirVec.copy(this.realistic.sunDir);
      this.sunLight.shadow.camera.left = -60;
      this.sunLight.shadow.camera.right = 60;
      this.sunLight.shadow.camera.top = 80;
      this.sunLight.shadow.camera.bottom = -80;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 260;
      this.sunLight.shadow.bias = -0.00028;
      this.sunLight.shadow.normalBias = 0.032;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    } else {
      this.sunLight.position.set(midX + 64, 70, midZ + 48);
      this.sunLight.shadow.camera.left = -78;
      this.sunLight.shadow.camera.right = 78;
      this.sunLight.shadow.camera.top = 82;
      this.sunLight.shadow.camera.bottom = -82;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 270;
      this.sunLight.shadow.bias = -0.00035;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    this.sunLight.target.position.set(midX, targetY, midZ);
    this.sunLight.target.updateMatrixWorld();
  }

    private loadHole(holeIndex: number): void {
    const naturalAdvance = this.advancingAfterHole;
    this.advancingAfterHole = false;
    this.closeZoomCamera();
    const idx = selectFantasyHole(this.session, holeIndex);
    const hole = this.cfg.holes[idx] ?? this.cfg.holes[0];

    this.dropAllLooks();
    // A search still running belongs to the previous hole.
    this.clearPendingClickShot();

    // Choose the shared physical layout once. A season change during play
    // must not move a lie, tee, obstacle or bunker beneath the ball.
    this.field = new CourseField(hole, this.cfg.id, this.visualStyle === "realistic" ? "studio" : false);
    this.greenSurvey = null;
    this.puttGrid.setGreen(null);
    this.surveyDue = this.elapsed + 0.7;
    this.fitFogToHole();
    const launchOpts = getGolfLaunchOptions();
    this.wind = generateHoleWind(launchOpts.windMode, idx + 1);
    this.gimmeDistanceM = launchOpts.gimmeDistanceM;
    this.aimTarget = null;
    this.aimClick.clear();
    this.minimap.setHole(this.field);
    this.hud.hideShotTelemetry();
    const look = this.buildLook(this.visualStyle);
    this.builtTerrain = look.terrain;
    this.builtFoliage = look.foliage;
    this.queueTerrainClicks();
    this.treeField = look.foliage.obstacles?.length ? new TreeField(look.foliage.obstacles, (x, z) => this.field.sampleHeight(x, z)) : null;
    this.minimap.setTrees(this.builtFoliage.trees);
    // the other look the player uses is built a moment later, while they size up the hole
    this.warmAt = this.elapsed + 1.2;

    // Center shadow frustum over this hole's corridor
    const midX = (hole.teePos[0] + hole.greenPos[0]) * 0.5;
    const midZ = (hole.teePos[1] + hole.greenPos[1]) * 0.5;
    this.positionSunForVisualStyle(midX, midZ, hole.greenElevation);
    // Fix the view to the hole, never to the player's subsequent changes of aim.
    const bearing = Math.atan2(hole.greenPos[0] - hole.teePos[0], hole.teePos[1] - hole.greenPos[1]);
    const mirror = this.field.layout.terrain === "coastal-left" || (!hole.coastal && idx % 3 === 1);
    this.vistaSide = mirror ? -1 : 1;
    this.vistaAim = -bearing + 0.20 * Math.sin(idx * 2.4);
    this.showVista();
    this.skyDome.position.set(midX, 0, midZ);
    this.realisticSky.mesh.position.set(midX, 0, midZ);

    // Every player starts at their tee: the tee box, or the forward tee for those on the family rules
    this.parkedLies.clear();
    this.playerLies = this.session.players.map((_p, i) => ({
      pos: this.teeSpotFor(i),
      strokes: 0,
      holed: false,
      bonusPoints: 0,
    }));

    this.inFlight = false;
    this.nextHoleTimer = 0;
    this.settleTimer = 0;
    this.clearTrail();
    this.shotOptions = null;
    this.shotHazard = null;
    this.rescue = null;
    this.touchdown = 0;
    this.hud.setShotOptions(false);

    this.placeFindBoard();
    this.placeForwardMarkers();
    this.syncBallToActivePlayer(true);
    this.beginBlockView();
    this.hud.sync(this.session);
    // Results of the hole just played stay on this hole until its first shot
    const prevResults = this.prevHoleResults.holeLoaded(idx, naturalAdvance);
    if (prevResults) this.hud.showPreviousHoleResults(prevResults);
    else this.hud.hidePreviousHoleResults();
    // what kind of land this hole lies over, said once on the tee
    if (this.field.landform) {
      const land = describeLandform(this.field.landform);
      this.hud.showCallout(land.sv, land.en);
    }
  }

  /** Match distant scenery to the actual landform. The town frames the outward and home holes. */
  private holeVista(): string {
    const { hole } = this.field;
    const n = hole.holeNumber;
    if (this.cfg.id === "old-heath" && n > 2 && n < 16) {
      return n <= 6 || n >= 13 ? "/assets/vistas/links-dunes.webp" : "/assets/vistas/links-fields.webp";
    }
    if (this.cfg.id === "cliff-coast") {
      if (!hole.coastal) return "/assets/vistas/cypress-hills.webp";
      if (![5, 7, 17, 18].includes(n)) return "/assets/vistas/pacific.webp";
    }
    switch (hole.blockBiome) {
      case "volcano": return "/assets/arenas/blocks-lava.webp";
      case "mountain-pass": return "/assets/arenas/blocks-ice.webp";
      case "sky-islands":
      case "ocean-cliff":
      case "mesa":
      case "cave": return `/assets/vistas/${hole.blockBiome}.webp`;
      case "village": return "/assets/vistas/block-kingdom.webp";
    }
    return COURSE_PALETTES[this.cfg.id].horizonUrl;
  }

  /**
   * The hole's far scenery as the look in use shows it (drawnVista.ts): a photograph is a painting
   * in Tecknat, the Block look has scenery built of blocks, and both stand in the look's haze.
   */
  private showVista(): void {
    if (!this.field) return;
    const vista = this.horizonPanorama.material as THREE.MeshBasicMaterial;
    const at = { course: this.cfg.id, coastal: !!this.field.hole.coastal };
    const picture = (look: VisualStyle) => {
      const url = vistaForLook(this.holeVista(), look, at);
      const map = loadArenaTexture(url, { repeatX: turnsForVista(url), flipX: true });
      if (map) {
        map.wrapS = THREE.MirroredRepeatWrapping;
        map.wrapT = THREE.ClampToEdgeWrapping;
      }
      return { url, map };
    };
    // the other looks' pictures are fetched now, so that changing look does not show an empty horizon
    for (const look of ["cartoon", "block", "realistic"] as const) if (look !== this.visualStyle) picture(look);
    const shown = picture(this.visualStyle);
    vista.map = shown.map;
    this.horizonPanorama.scale.y = heightForLook(shown.url, this.visualStyle);
    // the middle of a picture (or of its mirror image) lies down the hole
    this.horizonPanorama.rotation.y = this.vistaSide * Math.PI / turnsForVista(shown.url) + this.vistaAim;
    // how far the end of the hole is itself faded into the haze: the picture stands behind that
    const fog = this.scene.fog;
    const farEnd = fog instanceof THREE.Fog ? (this.field.hole.distanceM - fog.near) / Math.max(1, fog.far - fog.near) : 0;
    // 1.12: the exposure render() draws the drawn looks with
    this.vistaHaze.set(
      hazeForLook(shown.url, this.visualStyle, false, farEnd, mistyHole(this.cfg.id, this.field.hole.holeNumber)),
      getEffectivePalette(this.cfg.id, this.visualStyle).fogColor,
      1.12,
    );
  }

  /**
   * The tee player `index` plays this hole from (Round Settings: one tee for everyone, or each
   * player their own), and what is left of the hole from it.
   */
  private readonly teeCache = new Map<string, { spot: TeeSpot; id: TeeId }>();
  private teeCacheField?: CourseField;

  private teeOf(index: number): { spot: TeeSpot; id: TeeId } {
    if (this.teeCacheField !== this.field) {
      this.teeCacheField = this.field;
      this.teeCache.clear();
    }
    const choice = playerTeeChoice(index), level = playerAssistLevel(index);
    const key = choice + level;
    let tee = this.teeCache.get(key);
    if (!tee) {
      tee = resolveTee(this.field, choice, level);
      this.teeCache.set(key, tee);
    }
    return tee;
  }

  /** The holes' grounds, made when the list of holes is first shown, for their lengths from each tee. */
  private readonly listed = new Map<number, CourseField>();

  /** How long a hole of the course is from the tee the player at hand plays (m). */
  private holeLengthM(idx: number): number {
    const spec = this.cfg.holes[idx];
    if (!spec) return 0;
    let ground = this.listed.get(idx);
    if (!ground) this.listed.set(idx, (ground = new CourseField(spec, this.cfg.id)));
    const me = this.session.activePlayerIndex;
    return resolveTee(ground, playerTeeChoice(me), playerAssistLevel(me)).spot.lengthM;
  }

  /** Where player `index` tees off on this hole. */
  private teeSpotFor(index: number): THREE.Vector3 {
    const { spot } = this.teeOf(index);
    return new THREE.Vector3(spot.x, this.field.sampleHeight(spot.x, spot.z) + 0.16, spot.z);
  }

  // The main tee already has its own furniture. Every tee box ahead of it wears a pair of low
  // markers in its colour, as on a real hole, and so does a junior tee out on the fairway that
  // someone plays from: on the actual surface and outside the line of play.
  private readonly forwardTees = new THREE.Group();
  private readonly teeCap = new THREE.SphereGeometry(0.18, 20, 12);
  private readonly teeFoot = new THREE.CylinderGeometry(0.15, 0.20, 0.12, 16);
  private readonly capPaints = new Map<TeeId, THREE.MeshStandardMaterial>();
  private readonly footPaint = new THREE.MeshStandardMaterial({ color: 0x233640 });

  private capPaint(id: TeeId): THREE.MeshStandardMaterial {
    let paint = this.capPaints.get(id);
    if (!paint) {
      paint = new THREE.MeshStandardMaterial({ color: TEE_INFO[id].hex, roughness: 0.32 });
      this.capPaints.set(id, paint);
    }
    return paint;
  }

  private placeForwardMarkers(): void {
    this.forwardTees.clear();
    if (!this.forwardTees.parent) this.scene.add(this.forwardTees);
    const [tx, tz] = this.field.hole.teePos;
    // (ahead: how far in front of the ball the markers stand)
    const tees: { x: number; z: number; heading: number; ahead: number; id: TeeId }[] = [];
    for (const t of this.field.forwardTees) {
      tees.push({ x: t.x, z: t.z, heading: Math.atan2(t.tx, -t.tz), ahead: 1, id: t.id });
    }
    // (where each player tees off, not where their ball lies now: the markers are set out again
    //  when the look is changed in the middle of a hole, and stood beside the balls on the green)
    for (let i = 0; i < this.playerLies.length; i++) {
      const { spot, id } = this.teeOf(i);
      if (Math.hypot(spot.x - tx, spot.z - tz) < 6 || tees.some(p => Math.hypot(p.x - spot.x, p.z - spot.z) < 5)) continue;
      tees.push({ x: spot.x, z: spot.z, heading: this.computeAutoAimHeading(spot.x, spot.z), ahead: 0, id });
    }
    for (const tee of tees) {
      const cx = tee.x + tee.ahead * Math.sin(tee.heading);
      const cz = tee.z - tee.ahead * Math.cos(tee.heading);
      const ballY = this.field.sampleHeight(tee.x, tee.z) + 0.16;
      for (const side of [-2.7, 2.7]) {
        const x = cx + side * Math.cos(tee.heading);
        const z = cz + side * Math.sin(tee.heading);
        const y = this.field.sampleHeight(x, z);
        if (y <= this.field.waterLevel || Math.abs(y - ballY) > 0.85) continue;
        const foot = new THREE.Mesh(this.teeFoot, this.footPaint);
        const cap = new THREE.Mesh(this.teeCap, this.capPaint(tee.id));
        foot.position.set(x, y + 0.04, z);
        cap.position.set(x, y + 0.21, z);
        foot.castShadow = cap.castShadow = true;
        this.forwardTees.add(foot, cap);
      }
    }
  }

  private getActiveLie(): PlayerLie {
    return this.playerLies[this.session.activePlayerIndex] ?? this.playerLies[0];
  }

  /**
   * Stands the board of finds beside the start of the hole: a little ahead of the tee that is nearest
   * the green (a forward tee, when someone plays from one), to one side of the line, turned back to
   * the player, on the ground as it lies there and out of sand, water and the green. The drawn looks
   * only: the Realistic look has no signs on the course.
   */
  private placeFindBoard(): void {
    const board = this.findBoard;
    if (!board) return;
    board.group.visible = false;
    if (this.visualStyle === "realistic" || this.playerLies.length === 0) return;
    const [pinX, pinZ] = this.field.pinPos;
    let tee = this.playerLies[0].pos;
    for (const lie of this.playerLies) {
      if (Math.hypot(pinX - lie.pos.x, pinZ - lie.pos.z) < Math.hypot(pinX - tee.x, pinZ - tee.z)) tee = lie.pos;
    }
    const heading = this.computeAutoAimHeading(tee.x, tee.z);
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const toPin = Math.hypot(pinX - tee.x, pinZ - tee.z);
    let spot: [number, number] | null = null;
    for (const [side, ahead] of [[-9, 20], [9, 20], [-11, 27], [11, 27], [-8, 14], [8, 14]] as const) {
      if (ahead > toPin - 12) continue;
      const x = tee.x + fx * ahead - fz * side;
      const z = tee.z + fz * ahead + fx * side;
      const surface = this.field.sampleSurface(x, z);
      if (surface === "water" || surface === "bunker" || surface === "cliff" || surface === "green" || surface === "fringe") continue;
      spot = [x, z];
      if (surface === "rough") break;
    }
    if (!spot) return;
    board.group.position.set(spot[0], this.field.sampleHeight(spot[0], spot[1]), spot[1]);
    board.group.rotation.y = Math.atan2(tee.x - spot[0], tee.z - spot[1]);
    board.group.visible = true;
  }

  /**
   * Where the player is set up to look: down the fairway to the landing zone a drive ahead on a long
   * hole or a dogleg (smartAim.ts), and straight at the flag inside a wedge's reach and on the green.
   * Used when a hole starts and whenever the next shot is set up after a stroke, a drop or a mulligan.
   */
  private computeAutoAimHeading(fromX: number, fromZ: number): number {
    return smartAimHeading(this.field, fromX, fromZ, this.field.hole.par);
  }

  private syncBallToActivePlayer(snapCamera: boolean): void {
    const lie = this.getActiveLie();
    this.ballPos.copy(lie.pos);
    this.safeDropPos.copy(lie.pos);
    this.ballVel.set(0, 0, 0);
    this.ballMesh.position.copy(this.ballPos);

    this.aimTarget = null;
    // (the short click confirmation is left to fade by itself: a ball put down on the launch monitor
    //  re-syncs the lie and must not wipe the feedback of a click made a moment earlier)
    this.syncPutting();
    // (on the family rules a putt is lined up on its read: struck straight at the right pace, it goes in)
    this.aimHeading = this.putting && this.puttRead && this.kidsRules()
      ? this.puttRead.heading
      : this.computeAutoAimHeading(this.ballPos.x, this.ballPos.z);
    this.freeCam.ref = this.aimHeading;
    this.syncAimChevrons();
    this.updateAimLine();
    this.updateTelemetry();

    // the view the player has picked (behind the ball, high, low or from the green)
    this.syncCameraToAim();
    this.refreshBlades();

    if (snapCamera) {
      this.camera.position.copy(this.camTargetPos);
      this.camCurrentLook.copy(this.camLookAt);
      this.camera.lookAt(this.camCurrentLook);
    }
  }

  /** Whether the view at hand is the player's own from the tee: the ordinary view, before the first stroke. */
  private standingOnTee(): boolean {
    return this.cameraPresetIdx === 0 && !this.putting && this.getActiveLie().strokes === 0;
  }

  /**
   * How far behind the ball the eye is on the tee. The screen is the wall the player hits at, so
   * they are to stand on the tee, not look at it from behind: near enough that its turf fills the
   * foot of the picture from side to side, with a marker standing on either hand (2.25 m out, not
   * quite two thirds of the way to the picture's edge: clear of the panels in its corners, on a
   * 4:3 screen too).
   */
  private teeBackM(): number {
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect;
    // (the panels keep their size, so they take more of a narrow picture)
    const share = this.camera.aspect < 1.5 ? 0.6 : 0.63;
    return Math.min(6.1, Math.max(3.4, 2.25 / (halfWidth * share)));
  }

  /** Whether the ball is teed up at the top of something tall (a tree, a boot, a tower of blocks). */
  private onHighTee(): boolean {
    const { hole, teeRise } = this.field;
    return (teeRise > 0 || (hole.blockTower ?? 0) > 0) && Math.hypot(this.ballPos.x - hole.teePos[0], this.ballPos.z - hole.teePos[1]) < 6;
  }

  private teeEye: { field: CourseField; x: number; z: number; eye: number } | null = null;

  /**
   * The height of the eye over the tee: a standing player's, and only where the land ahead (or the
   * edge of a tee high up on something) would hide the hole from there, as much more as shows it,
   * up to TEE_EYE_MAX_M (or HIGH_TEE_EYE_MAX_M).
   */
  private teeEyeM(): number {
    const { x: bx, z: bz } = this.ballPos;
    const kept = this.teeEye;
    if (kept && kept.field === this.field && Math.hypot(kept.x - bx, kept.z - bz) < 0.5) return kept.eye;
    const f = this.field;
    const [pinX, pinZ] = f.pinPos;
    const toPin = Math.hypot(pinX - bx, pinZ - bz);
    const high = this.onHighTee();
    const back = high ? HIGH_TEE_BACK_M : this.teeBackM();
    const ground = f.sampleHeight(bx, bz);
    /** The lowest eye over the tee that sees a point `over` metres above the ground at (x, z). */
    const eyeFor = (x: number, z: number, over: number): number => {
      const d = Math.hypot(x - bx, z - bz) || 1;
      const ex = bx - ((x - bx) / d) * back;
      const ez = bz - ((z - bz) / d) * back;
      const y = f.sampleHeight(x, z) + over;
      let least = 0;
      for (let s = 2; s < d + back - 3; s += s < 40 ? 1.5 : 4) {
        const k = s / (d + back);
        least = Math.max(least, (f.sampleHeight(ex + (x - ex) * k, ez + (z - ez) * k) + 0.1 - y * k) / (1 - k) - ground);
      }
      return least;
    };
    // the flag, and the fairway from where a drive comes down
    const needs: number[] = [];
    const step = Math.max(1, Math.floor(f.samples.length / 16));
    for (let i = 0; i < f.samples.length; i += step) {
      const p = f.samples[i];
      if (Math.hypot(p.x - bx, p.z - bz) < Math.min(60, toPin * 0.5) || Math.hypot(p.x - pinX, p.z - pinZ) > toPin) continue;
      needs.push(eyeFor(p.x, p.z, 0.3));
    }
    needs.sort((a, b) => a - b);
    // (a third of it in view is a hole to aim at; on a par 3 it is the flag that counts)
    const fairway = needs.length > 0 ? needs[Math.floor(needs.length / 3)] : 0;
    const need = f.hole.par === 3 ? eyeFor(pinX, pinZ, 2) : fairway;
    const eye = Math.min(high ? HIGH_TEE_EYE_MAX_M : TEE_EYE_MAX_M, Math.max(TEE_EYE_M, need + 0.1));
    this.teeEye = { field: f, x: bx, z: bz, eye };
    return eye;
  }

  private syncCameraToAim(): void {
    const dirX = Math.sin(this.aimHeading);
    const dirZ = -Math.cos(this.aimHeading);
    if (this.cameraPresetIdx === 3 && this.syncGreenCamera()) return;
    if (this.cameraPresetIdx === FREE_VIEW) {
      this.syncFreeCamera();
      return;
    }
    const presets = [
      { back: 8.4, up: 3.55, minGround: 2.95, lookMult: 0.45 },
      { back: 16.0, up: 10.5, minGround: 8.5, lookMult: 0.65 },
      { back: 5.8, up: 2.25, minGround: 1.9, lookMult: 0.35 },
    ];
    if (this.putting && this.cameraPresetIdx !== 1) {
      this.syncPuttingCamera(dirX, dirZ);
      return;
    }
    const atTee = this.standingOnTee();
    if (atTee) {
      const up = this.teeEyeM() - BALL_CARRY_M;
      // (an eye that is raised steps back by as much, so that it looks out over the hole and not down at the turf)
      const back = Math.min(this.onHighTee() ? HIGH_TEE_BACK_M : 6.2, this.teeBackM() * up / (TEE_EYE_M - BALL_CARRY_M));
      presets[0] = this.field.hole.skyIslands ? { ...SKY_TEE_CAMERA, minGround: 1.5, lookMult: .38 } : { back, up, minGround: 1.5, lookMult: 0.38 };
    }
    let preset = presets[this.cameraPresetIdx % presets.length] ?? presets[0];
    // Under the trees the camera gets down below the crowns, close behind the ball: the view
    // you have when punching out of the woods, instead of a face full of leaves.
    // (on the tee the eye is under them already)
    if (!atTee && this.cameraPresetIdx !== 1 && this.underCanopy(this.ballPos.x - dirX * preset.back, this.ballPos.z - dirZ * preset.back)) {
      preset = { back: 5.0, up: 1.7, minGround: 1.5, lookMult: 0.35 };
    }
    // Step in toward the ball when a tree stands where the camera would: it must not sit in a
    // crown, nor look at the ball through a trunk.
    // A family tee can start just beyond a hoop or a hurdle. Step in front of it
    // instead of moving a playable obstacle or changing the length of the hole.
    if (this.cameraPresetIdx === 0 && getRoundSetup().characters) {
      for (const prop of this.field.hole.features) {
        const dx = this.ballPos.x - prop.x;
        const dz = this.ballPos.z - prop.z;
        const behind = dx * dirX + dz * dirZ;
        const half = Math.max(2, (prop.width ?? 0) * 0.6, prop.radius ?? 0);
        if (behind <= 0 || behind > preset.back + half || Math.abs(dx * dirZ - dz * dirX) > half + 3) continue;
        const back = Math.min(preset.back, Math.max(4, behind - half - 1));
        preset = atTee ? { ...preset, back } : { ...preset, back, up: back * 0.44, minGround: Math.min(3, back * 0.36) };
      }
    }
    const back = this.clearCameraBack(dirX, dirZ, preset.back);
    const camX = this.ballPos.x - dirX * back;
    const camZ = this.ballPos.z - dirZ * back;
    const groundAtCam = Math.max(this.field.waterLevel, this.field.sampleHeight(camX, camZ));
    const camY = Math.max(this.ballPos.y + preset.up, groundAtCam + preset.minGround);
    this.camTargetPos.set(camX, camY, camZ);
    const lookDist = Math.min(68, Math.max(16, Math.hypot(this.field.pinPos[0] - this.ballPos.x, this.field.pinPos[1] - this.ballPos.z) * preset.lookMult));
    const lookX = this.ballPos.x + dirX * lookDist;
    const lookZ = this.ballPos.z + dirZ * lookDist;
    // look at the ground ahead, but never more steeply down than a glance: from a tee high on a cliff
    // the view should take in the hole below, not the turf at your feet
    const lookY = Math.max(this.field.sampleHeight(lookX, lookZ) + 0.45, this.ballPos.y - lookDist * 0.17);
    // Keep the ball just above the lower controls, even when looking uphill.
    const pitch = Math.atan2(camY - this.ballPos.y, back);
    const sight = camY - (back + lookDist) * Math.tan(pitch - (atTee ? 0.285 : 0.235));
    this.camLookAt.set(lookX, this.cameraPresetIdx === 0 ? sight : Math.min(lookY, sight), lookZ);
  }

  /**
   * The putting view: the camera low behind the ball, nearer for a short putt and further back and
   * higher for a long one, looking down the line of aim with the ball low in the picture and the
   * cup above the middle. (The high view keeps its own: from above is another way to read a green.)
   */
  private syncPuttingCamera(dirX: number, dirZ: number): void {
    const [pinX, pinZ] = this.field.pinPos;
    const dist = Math.hypot(pinX - this.ballPos.x, pinZ - this.ballPos.z);
    const wantBack = Math.min(6.5, Math.max(2.8, 2.4 + dist * 0.2));
    const up = Math.min(3.2, Math.max(1.3, 1.15 + dist * 0.1));
    const back = this.clearCameraBack(dirX, dirZ, wantBack);
    const camX = this.ballPos.x - dirX * back;
    const camZ = this.ballPos.z - dirZ * back;
    const ballY = this.ballPos.y - BALL_CARRY_M;
    const camY = Math.max(ballY + up * (back / wantBack), Math.max(this.field.waterLevel, this.field.sampleHeight(camX, camZ)) + 0.9);
    this.camTargetPos.set(camX, camY, camZ);
    const pinY = this.field.sampleHeight(pinX, pinZ);
    // (how far ahead the cup is along the aim: the aim can be turned off it)
    const ahead = Math.max(1.5, (pinX - this.ballPos.x) * dirX + (pinZ - this.ballPos.z) * dirZ);
    const toBall = Math.atan2(camY - ballY, back);
    const toCup = Math.atan2(camY - pinY, back + ahead);
    const pitch = toCup + (toBall - toCup) * 0.4;
    const reach = back + ahead * 0.6;
    this.camLookAt.set(this.ballPos.x + dirX * ahead * 0.6, camY - reach * Math.tan(pitch), this.ballPos.z + dirZ * ahead * 0.6);
  }

  /**
   * Whether the ball at hand is to be putted, and everything that follows from it: the green is
   * surveyed (once a hole), the grid is shown, the putt is read and its figures go to the HUD.
   * Called whenever a ball is put down for a player.
   */
  private syncPutting(): void {
    const lie = this.getActiveLie();
    const surf: CourseSurface = lie.strokes === 0 ? "tee" : this.field.sampleSurface(this.ballPos.x, this.ballPos.z);
    this.putting = !lie.holed && !this.session.roundFinished && (surf === "green" || surf === "fringe");
    this.puttRead = null;
    this.puttGrid.threadEnd();
    (this.aimLine.material as THREE.LineDashedMaterial).scale = this.putting ? 4 : 1;
    if (!this.putting) {
      this.puttGrid.show(false);
      this.puttGrid.setPath(null);
      this.hud.setPutting(null);
      return;
    }
    const survey = this.surveyHoleGreen();
    const [pinX, pinZ] = this.field.pinPos;
    const dist = Math.hypot(pinX - this.ballPos.x, pinZ - this.ballPos.z);
    const elev = this.field.sampleHeight(pinX, pinZ) - this.field.sampleHeight(this.ballPos.x, this.ballPos.z);
    const gravity = BASE_GRAVITY * (this.cfg.gravityScale ?? 1.0) * GRAVITY_SCALE[getBallDynamics().gravity];
    // The grid and the figures are for everyone. The read is help: none on the Pro level, where to
    // aim from the club player's level, and the line drawn on the green on the family rules.
    const level = playerAssistLevel(this.session.activePlayerIndex);
    this.puttRead = level >= 2 ? readPutt(survey, this.ballPos.x, this.ballPos.z, gravity) : null;
    this.puttGrid.setPath(level >= 3 && this.puttRead ? this.puttRead.path : null);
    this.puttGrid.show(this.greenGridOn);
    this.hud.setPutting({ distanceM: dist, elevM: elev, playsLikeM: puttPlaysLikeM(dist, elev), aimOffsetM: this.puttRead?.aimOffsetM });
  }

  /**
   * The survey of this hole's green, made when first asked for. That takes a fiftieth of a second
   * and the grid's shaders are built with it, so it is done a moment after the hole is loaded
   * (see update), while the player sizes up the hole, and not in the frame a ball stops on the green.
   */
  private surveyHoleGreen(): GreenSurvey {
    if (!this.greenSurvey) {
      this.greenSurvey = surveyGreen(this.field);
      this.puttGridOn = this.builtTerrain;
      this.puttGrid.setGreen(this.greenSurvey, this.builtTerrain ? planeMeshGround(this.builtTerrain.terrainMesh) : null);
      this.puttGrid.prewarm();
    }
    return this.greenSurvey;
  }

  /**
   * Where the ball is drawn. Its flight is stepped 240 times a second whatever the frame rate, so a
   * frame showed the ball after a whole number of steps: one, two or three of them at 120 frames a
   * second, three, four or five at 60, as the frame times happened to fall, and from the putting
   * view that was a ball that hopped its way to the cup. What a frame has left over is less than a
   * step: the ball is drawn that much further along its way. Drawing only: `ballPos` is the ball
   * the game plays with.
   */
  private drawnBall(): THREE.Vector3 {
    this.ballDraw.copy(this.ballPos);
    if (this.inFlight && this.flightStepLeft > 0) {
      this.ballDraw.addScaledVector(this.ballVel, this.flightStepLeft);
      // (never through the turf: a ball about to land is drawn on the ground, as the next step will have it)
      const floor = this.field.sampleHeight(this.ballDraw.x, this.ballDraw.z) + BALL_CARRY_M;
      if (this.ballDraw.y < floor) this.ballDraw.y = floor;
    }
    return this.ballDraw;
  }

  private toggleGreenGrid(): void {
    this.greenGridOn = !this.greenGridOn;
    this.puttGrid.show(this.putting && this.greenGridOn);
    this.hud.showCallout(this.greenGridOn ? "Greenrutnät på (G)" : "Greenrutnät av (G)", this.greenGridOn ? "Green grid on (G)" : "Green grid off (G)");
  }

  /** Whether a spot is under the trees: one standing right by it, or a few close round it. */
  private underCanopy(x: number, z: number): boolean {
    const trees = this.builtFoliage?.trees;
    if (!trees) return false;
    let close = 0;
    for (const t of trees) {
      const dx = t.x - x;
      const dz = t.z - z;
      if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
      const d = Math.hypot(dx, dz);
      if (d < 4.2) return true;
      if (d < 8) close++;
    }
    return close >= 2;
  }

  /**
   * How far behind the ball the camera can stand: the distance asked for, or the longest shorter
   * one that keeps it out of the trees (clear of every crown, no trunk between it and the ball).
   */
  private clearCameraBack(dirX: number, dirZ: number, want: number): number {
    const trees = this.builtFoliage?.trees;
    if (!trees || trees.length === 0) return want;
    const bx = this.ballPos.x;
    const bz = this.ballPos.z;
    // only the trees near enough to matter
    const near = trees.filter((t) => Math.abs(t.x - bx) < want + 5 && Math.abs(t.z - bz) < want + 5);
    if (near.length === 0) return want;
    const CROWN = 3.2;
    const TRUNK = 0.9;
    const blocked = (back: number): boolean => {
      const cx = bx - dirX * back;
      const cz = bz - dirZ * back;
      for (const t of near) {
        if (Math.hypot(t.x - cx, t.z - cz) < CROWN) return true;
        // distance from the trunk to the sight line camera -> ball
        const along = (t.x - bx) * -dirX + (t.z - bz) * -dirZ;
        if (along > 0.6 && along < back) {
          const off = Math.abs((t.x - bx) * dirZ - (t.z - bz) * dirX);
          if (off < TRUNK) return true;
        }
      }
      return false;
    };
    for (const k of [1, 0.82, 0.66, 0.52, 0.4, 0.3]) {
      if (!blocked(want * k)) return want * k;
    }
    return want * 0.3;
  }

  private nudgeAim(dir: -1 | 1): void {
    if (this.inFlight) return;
    this.aimTarget = null;
    this.aimClick.clear();
    // (a putt is lined up in half degrees: 5 cm at the cup of a six-metre putt)
    this.aimHeading += dir * (((this.putting ? 0.5 : 2.5) * Math.PI) / 180);
    this.updateAimLine();
    this.syncCameraToAim();
    this.updateTelemetry();
  }

  private resetAimToPin(): void {
    if (this.inFlight || !this.field) return;
    this.aimTarget = null;
    this.aimClick.clear();
    const [pinX, pinZ] = this.field.pinPos;
    this.aimHeading = Math.atan2(pinX - this.ballPos.x, -(pinZ - this.ballPos.z));
    this.updateAimLine();
    this.syncCameraToAim();
    this.updateTelemetry();
  }

  private cycleCameraView(): void {
    if (this.inFlight) return;
    this.setCameraView(CAMERA_VIEWS[(this.cameraPresetIdx + 1) % CAMERA_VIEWS.length]);
  }

  private setCameraView(view: CameraView): void {
    const was = this.cameraPresetIdx;
    this.cameraPresetIdx = Math.max(0, CAMERA_VIEWS.indexOf(view));
    this.hud.setCameraView(view);
    if (view === "free" && was !== this.cameraPresetIdx) {
      this.freeCam.ref = this.aimHeading;
      this.hud.showCallout("Fri kamera: dra för att se dig om, scrolla för att zooma", "Free camera: drag to look around, scroll to zoom");
    }
    if (!this.inFlight) {
      this.syncCameraToAim();
      this.syncAimChevrons();
    }
  }

  /**
   * The free view: the camera stands where the player has turned it to, on a sphere round the ball
   * (yaw 0 is behind the ball, looking down the line of aim), and never under the ground.
   */
  private syncFreeCamera(): void {
    const f = this.freeCam;
    // (measured from the line the ball was first aimed on at this lie: turning the aim afterwards
    //  moves the aim line in the picture, not the camera the player has placed)
    const a = f.ref + Math.PI + f.yaw;
    const flat = Math.cos(f.pitch) * f.dist;
    const camX = this.ballPos.x + Math.sin(a) * flat;
    const camZ = this.ballPos.z - Math.cos(a) * flat;
    const camY = Math.max(this.ballPos.y + Math.sin(f.pitch) * f.dist, this.field.sampleHeight(camX, camZ) + 0.9);
    this.camTargetPos.set(camX, camY, camZ);
    // from close by the eye rests on the ball; from far off, a little beyond it down the line of
    // aim, so the hole ahead is in the picture
    const ahead = Math.min(30, Math.max(0, f.dist - 12) * 0.6) * Math.max(0, Math.cos(f.ref + f.yaw - this.aimHeading));
    const lookX = this.ballPos.x + Math.sin(this.aimHeading) * ahead;
    const lookZ = this.ballPos.z - Math.cos(this.aimHeading) * ahead;
    this.camLookAt.set(lookX, Math.max(this.ballPos.y, this.field.sampleHeight(lookX, lookZ)) + 0.8, lookZ);
  }

  /** Turn the free camera by a drag of (dx, dy) pixels, or move it in and out (zoom > 1 is further off). */
  private moveFreeCamera(dx: number, dy: number, zoom = 1): void {
    const f = this.freeCam;
    f.yaw = Math.atan2(Math.sin(f.yaw - dx * 0.0055), Math.cos(f.yaw - dx * 0.0055));
    f.pitch = Math.min(1.45, Math.max(0.03, f.pitch + dy * 0.004));
    f.dist = Math.min(220, Math.max(3.5, f.dist * zoom));
    this.syncFreeCamera();
    // the camera is in the player's hand: it goes where it is put, without easing after
    this.camera.position.copy(this.camTargetPos);
    this.camCurrentLook.copy(this.camLookAt);
    this.camera.lookAt(this.camCurrentLook);
  }

  private readonly onFreeDragMove = (e: PointerEvent): void => {
    const d = this.freeDrag;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(e.clientX - d.down.clientX, e.clientY - d.down.clientY) < 6) return;
    d.moved = true;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!this.inFlight && this.cameraPresetIdx === FREE_VIEW) this.moveFreeCamera(dx, dy);
  };

  private readonly onFreeDragEnd = (): void => {
    const d = this.freeDrag;
    this.freeDrag = null;
    window.removeEventListener("pointermove", this.onFreeDragMove);
    window.removeEventListener("pointerup", this.onFreeDragEnd);
    window.removeEventListener("pointercancel", this.onFreeDragEnd);
    // a press that did not turn the camera is a click: it aims, as in every other view
    if (d && !d.moved) this.aimAtPointer(d.down);
  };

  private readonly onFreeWheel = (e: WheelEvent): void => {
    if (this.zoomCam.engaged) return;
    if (this.cameraPresetIdx !== FREE_VIEW || this.inFlight || this.flyover) return;
    e.preventDefault();
    this.moveFreeCamera(0, 0, Math.exp(Math.max(-240, Math.min(240, e.deltaY)) * 0.0014));
  };

  /**
   * The view from the green: the camera stands behind the flag, high enough to see the shot come
   * in, and looks back down the hole at the ball. (From within 40 m it would be looking at its own
   * feet, so there the ordinary view is used.)
   */
  private syncGreenCamera(): boolean {
    const [pinX, pinZ] = this.field.pinPos;
    const dx = pinX - this.ballPos.x;
    const dz = pinZ - this.ballPos.z;
    const d = Math.hypot(dx, dz);
    if (d < 40) return false;
    const ux = dx / d;
    const uz = dz / d;
    const camX = pinX + ux * 13;
    const camZ = pinZ + uz * 13;
    const ground = Math.max(this.field.sampleHeight(camX, camZ), this.field.sampleHeight(pinX, pinZ));
    this.camTargetPos.set(camX, ground + 7.5, camZ);
    this.camLookAt.set(pinX - ux * Math.min(60, d * 0.4), this.field.sampleHeight(pinX, pinZ) + 0.6, pinZ - uz * Math.min(60, d * 0.4));
    return true;
  }

  private roundOptions(): RoundOptions {
    const o = getGolfLaunchOptions();
    return { wind: o.windMode, gimmeM: o.gimmeDistanceM, sound: !this.ctx.audio.isMuted(), locale: getLocale(), commentary: getCommentaryMode() };
  }

  /** Wind, gimme, sound and language changed from the menu in the middle of a round. */
  private setRoundOption(patch: Partial<RoundOptions>): void {
    if (patch.wind) {
      setGolfLaunchOptions({ windMode: patch.wind });
      this.wind = generateHoleWind(patch.wind, this.field.hole.holeNumber);
      this.updateTelemetry();
    }
    if (patch.gimmeM !== undefined && patch.gimmeM !== this.gimmeDistanceM) {
      setGolfLaunchOptions({ gimmeDistanceM: patch.gimmeM });
      this.gimmeDistanceM = patch.gimmeM;
      // the gimme ring is drawn on the green: every look of the hole is drawn again
      const style = this.visualStyle;
      for (const key of [...this.looks.keys()]) if (key !== style) this.dropLook(key);
      this.rebuildHoleVisuals(true);
    }
    if (patch.sound !== undefined) {
      this.ctx.audio.setMuted(!patch.sound);
    }
    if (patch.locale) setLocale(patch.locale);
    if (patch.commentary) {
      setCommentaryMode(patch.commentary);
      if (patch.commentary === "off") this.hud.hideCommentary();
    }
    this.hud.setRoundOptions(this.roundOptions());
  }

  private suggestClub(playsLikeM: number, distM: number, surf: CourseSurface): string {
    if (surf === "green" || distM < 14) return "PT";
    if (surf === "bunker" && distM < 38) return "SW";
    if (playsLikeM >= 205) return "DR";
    if (playsLikeM >= 180) return "3W";
    if (playsLikeM >= 165) return "5I";
    if (playsLikeM >= 150) return "6I";
    if (playsLikeM >= 136) return "7I";
    if (playsLikeM >= 122) return "8I";
    if (playsLikeM >= 108) return "9I";
    if (playsLikeM >= 92) return "PW";
    if (playsLikeM >= 72) return "GW";
    if (playsLikeM >= 45) return "SW";
    return "LW";
  }

  private getLieCarryFactor(surf: CourseSurface, kids: boolean): number {
    if (surf === "bunker") return kids ? 0.88 : 0.75;
    if (surf === "rough") return kids ? 0.94 : 0.86;
    if (surf === "semi") return kids ? 0.98 : 0.95; // the first cut costs a little
    return 1.0;
  }

  private updateAimLine(): void {
    const dirX = Math.sin(this.aimHeading);
    const dirZ = -Math.cos(this.aimHeading);
    const pts: THREE.Vector3[] = [];
    // (for a putt: from the ball to a metre and a half past the cup, low on the green)
    const toPin = Math.hypot(this.field.pinPos[0] - this.ballPos.x, this.field.pinPos[1] - this.ballPos.z);
    const first = this.putting ? 0.35 : 1.5;
    const gap = this.putting ? Math.max(0.2, (toPin + 1.5 - first) / (AIM_LINE_POINTS - 1)) : 2.2;
    for (let i = 0; i < AIM_LINE_POINTS; i++) {
      const d = first + i * gap;
      const ax = this.ballPos.x + dirX * d;
      const az = this.ballPos.z + dirZ * d;
      const ay = this.field.sampleHeight(ax, az) + (this.putting ? 0.07 : 0.24);
      pts.push(new THREE.Vector3(ax, ay, az));
    }
    this.aimLine.geometry.setFromPoints(pts);
    this.aimLine.computeLineDistances();
    this.aimLine.visible = !this.inFlight;
    this.syncAimChevrons();
  }

  private syncAimChevrons(): void {
    if (!this.field) return;
    this.aimChevronMesh.visible = !this.inFlight && !this.session.roundFinished;
    if (this.aimChevronMesh.visible) {
      const groundY = this.field.sampleHeight(this.ballPos.x, this.ballPos.z);
      this.aimChevronMesh.position.set(this.ballPos.x, groundY + 0.045, this.ballPos.z);
      this.aimChevronMesh.rotation.y = -this.aimHeading;
      // (sized for a view from eight metres back; the putting view and the player on the tee stand close)
      this.aimChevronMesh.scale.setScalar(this.putting ? 0.4 : this.standingOnTee() ? 0.45 : 1);
    }
  }

  private updateTelemetry(): void {
    if (!this.field) return;
    const [pinX, pinZ] = this.field.pinPos;
    const pinY = this.field.sampleHeight(pinX, pinZ);
    const dist = Math.hypot(pinX - this.ballPos.x, pinZ - this.ballPos.z);
    const elevDelta = pinY - (this.ballPos.y - 0.14);
    // (the board over the pin says what the putting read-out says: from the ground the ball lies on)
    this.builtTerrain?.useScreenBeacon();
    this.syncAimChevrons();

    const lie = this.getActiveLie();
    const surf: CourseSurface = lie.strokes === 0 ? "tee" : this.field.sampleSurface(this.ballPos.x, this.ballPos.z);
    const playsLikeM = computePlaysLikeDistance(dist, elevDelta, this.wind, this.aimHeading);
    const lieCarryPct = Math.round(this.getLieCarryFactor(surf, this.kidsRules()) * 100);
    const lieSpinPct = surf === "bunker" ? 65 : surf === "rough" ? 80 : surf === "semi" ? 90 : surf === "fringe" ? 95 : 100;
    let slopeUpDeg = 0;
    let slopeRightDeg = 0;
    if (surf !== "tee") {
      const dirX = Math.sin(this.aimHeading);
      const dirZ = -Math.cos(this.aimHeading);
      const rightX = Math.cos(this.aimHeading);
      const rightZ = Math.sin(this.aimHeading);
      const step = 0.6;
      const hFwd = this.field.sampleHeight(this.ballPos.x + dirX * step, this.ballPos.z + dirZ * step);
      const hBack = this.field.sampleHeight(this.ballPos.x - dirX * step, this.ballPos.z - dirZ * step);
      const hRight = this.field.sampleHeight(this.ballPos.x + rightX * step, this.ballPos.z + rightZ * step);
      const hLeft = this.field.sampleHeight(this.ballPos.x - rightX * step, this.ballPos.z - rightZ * step);
      slopeUpDeg = (Math.atan2(hFwd - hBack, step * 2) * 180) / Math.PI;
      slopeRightDeg = (Math.atan2(hRight - hLeft, step * 2) * 180) / Math.PI;
    }
    const suggestedClub = this.suggestClub(playsLikeM, dist, surf);
    const myTee = this.teeOf(this.session.activePlayerIndex);
    this.hud.setCourseTelemetry({
      par: this.field.hole.par,
      tee: lie.strokes === 0 ? L(TEE_INFO[myTee.id].sv, TEE_INFO[myTee.id].en) : undefined,
      teeLengthM: myTee.spot.lengthM,
      stroke: lie.strokes + 1,
      distanceToPinM: dist,
      lie: surf,
      playsLikeM,
      elevDeltaM: elevDelta,
      lieCarryPct,
      lieSpinPct,
      suggestedClub,
      slopeUpDeg,
      slopeRightDeg,
    });
    this.hud.setWind(this.wind, this.aimHeading);
    // GSPro-style player stack (top-left): each player's live distance left to the pin.
    {
      const activeIdx = this.session.activePlayerIndex;
      this.hud.setPlayerHud(
        this.session.players.map((_p, i) => {
          const pl = this.playerLies[i];
          const active = i === activeIdx;
          const px = active ? this.ballPos.x : (pl?.pos.x ?? this.ballPos.x);
          const pz = active ? this.ballPos.z : (pl?.pos.z ?? this.ballPos.z);
          const holed = !!pl?.holed;
          return {
            distanceToPinM: holed ? 0 : Math.hypot(pinX - px, pinZ - pz),
            holeStroke: pl ? (holed ? Math.max(1, pl.strokes) : pl.strokes + 1) : 1,
            holed,
          };
        }),
      );
      this.hud.setHandedness(this.handednessOf(activeIdx));
    }
    this.minimap.update({
      ballX: this.ballPos.x,
      ballZ: this.ballPos.z,
      aimHeading: this.aimHeading,
      aimTarget: this.aimTarget,
      distanceToPinM: dist,
      playsLikeM,
      elevDeltaM: elevDelta,
      lie: surf,
      lieCarryPct,
      slopeUpDeg,
      slopeRightDeg,
      teeX: this.teeOf(this.session.activePlayerIndex).spot.x,
      teeZ: this.teeOf(this.session.activePlayerIndex).spot.z,
      teeCss: TEE_INFO[this.teeOf(this.session.activePlayerIndex).id].css,
    });
  }

  /** RH / LH per player, remembered between rounds (swingworld.handedness). */
  private handednessOf(idx: number): "RH" | "LH" {
    try {
      const raw = localStorage.getItem("swingworld.handedness");
      const arr = raw ? (JSON.parse(raw) as unknown) : null;
      return Array.isArray(arr) && arr[idx] === "LH" ? "LH" : "RH";
    } catch {
      return "RH";
    }
  }

  private toggleHandedness(idx: number): void {
    const next = this.handednessOf(idx) === "LH" ? "RH" : "LH";
    try {
      const raw = localStorage.getItem("swingworld.handedness");
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      const arr: string[] = Array.isArray(parsed) ? (parsed as string[]) : [];
      while (arr.length <= idx) arr.push("RH");
      arr[idx] = next;
      localStorage.setItem("swingworld.handedness", JSON.stringify(arr));
    } catch {
      /* storage unavailable: the tile still switches for this round */
    }
    if (idx === this.session.activePlayerIndex) this.hud.setHandedness(next);
    window.dispatchEvent(new CustomEvent("swingworld:handedness", { detail: { player: idx, handed: next } }));
  }

  private clearTrail(): void {
    this.hqTracer.reset();
    this.trailPts.length = 0;
    this.trailLine.visible = false;
    this.tracer.clear();
    this.tracer.setOpacity(1);
    this.tracerFadeTimer = 0;
  }

  private goToNextHole(): void {
    this.nextHoleTimer = 0;
    const res = advanceFantasyHole(this.session);
    this.advancingAfterHole = !res.finished;
    if (res.finished) {
      this.ctx.audio.podiumFanfare();
      this.hud.openPodium(this.session);
      const end = this.formatState && this.formatOf === this.session ? roundLine(this.formatState, this.session.players.map((p) => p.name)) : null;
      if (end && end.sv) {
        this.hud.showCallout(end.sv, end.en);
        for (const seat of end.winners) this.ctx.reward?.({ seat, coins: 10 });
      }
    } else {
      this.loadHole(res.hole);
      this.hud.showTurnBanner(this.session);
    }
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.inFlight) return;
    // A ball put down does not undo the aim. (Every shot is preceded by a "ball ready", a keyboard
    // shot by its own: the aim the player had set by clicking or with the arrows was thrown away and
    // the shot went at the flag.)
    const target = this.aimTarget;
    const heading = this.aimHeading;
    this.syncBallToActivePlayer(false);
    if (target !== this.aimTarget || heading !== this.aimHeading) {
      this.aimTarget = target;
      this.aimHeading = heading;
      this.syncAimChevrons();
      this.updateAimLine();
      this.updateTelemetry();
      this.syncCameraToAim();
    }
  }

  onImpact(_event: ShotImpactEvent): void {
    if (this.cfg.id === "pirate-island") this.ctx.audio.cannonBoom();
    else if (this.cfg.id === "space-hop") this.ctx.audio.spaceLaunch();
    else {
      const lie = this.getActiveLie();
      const distM = Math.hypot(this.ballPos.x - this.field.pinPos[0], this.ballPos.z - this.field.pinPos[1]);
      const club = this.putting ? "putter" : (lie.strokes === 0 && this.field.hole.par >= 4 && distM > 180 ? "driver" : (distM < 105 ? "wedge" : "iron"));
      this.ctx.audio.clubHit(club, club === "putter" ? 0.55 : 0.92);
    }
  }

  /**
   * What a shot does to the ball before it moves: the velocity and spin it leaves with, once the
   * player's assist level, the boost and the lie have had their say. Nothing is changed here, so a
   * shot can be tried out before it is played (see shotToReach). `exact` is a shot aimed at a spot:
   * the magnet does not drag it off to the flag, and it may be a tap.
   */
  private launchOf(event: LaunchSource, exact: boolean) {
    // forgiveness level, boost and gravity picked in the in-round menu (see ballDynamics.ts)
    const dyn = getBallDynamics();
    // each player plays on their own level (Round Settings): dad on Pro, the children on Magnet
    let assist = assistProfile(playerAssistLevel(this.session.activePlayerIndex));
    if (exact && assist.magnet > 0) assist = { ...assist, magnet: 0 };
    const kids = assist.kidsRules;
    const rawLaunch = launchFromShot(event);
    const forgiven = getProfileForgiveness(kids ? "kids" : "adult");
    const assisted = applyAssistToLaunch(
      rawLaunch,
      assist,
      dyn.boostPct,
      GRAVITY_SCALE[dyn.gravity] * (this.cfg.gravityScale ?? 1.0),
      Math.hypot(this.field.pinPos[0] - this.ballPos.x, this.field.pinPos[1] - this.ballPos.z),
      { direction: forgiven.directionScale, sidespin: forgiven.sidespinScale },
    );
    const launch = { ...rawLaunch, ballSpeedMs: assisted.ballSpeedMs, direction: assisted.direction, sidespinRpm: assisted.sidespinRpm };
    // Gentle distance assist in Barn-läge so kids reach greens cleanly on the golf courses
    const surface: CourseSurface = this.getActiveLie().strokes === 0 ? "tee" : this.field.sampleSurface(this.ballPos.x, this.ballPos.z);
    const lieFactor = this.getLieCarryFactor(surface, kids);
    // (real flight: the measured ball speed is what flies; the family rules keep their gentle lift)
    const speedBoost = (kids ? 1.15 : 1.0) * lieFactor;
    // A putt rolls: on the green a ball struck along the ground stays on the ground. Elsewhere the
    // family rules still get every shot airborne; with real flight an adult's thin shot runs low.
    const onGreen = surface === "green" || surface === "fringe";
    // The global child profile raises low launch angles, including real putts.
    const putt = (kids && !exact && surface === "green") || (onGreen && launch.launchAngle < 0.09);
    // No shot leaves slower than 5.5 m/s, so a child's tap goes somewhere. A putt is the exception:
    // 5.5 m/s runs 27 m on a green (every putt on line dropped, every other one left the green), so a
    // putt rolls at the pace it was struck with. On the family rules it is given at least the pace
    // that reaches the cup: the line is still the player's to find.
    const slowest = exact ? 0.4 : !putt ? 5.5 : kids ? Math.min(5.5, this.puttPaceToCup()) : 0.4;
    const spd = Math.max(slowest, launch.ballSpeedMs * speedBoost);
    const spinLieFactor = surface === "bunker" ? 0.65 : surface === "rough" ? 0.80 : surface === "semi" ? 0.90 : surface === "fringe" ? 0.95 : 1.0;
    const backspinRpm = Math.round(launch.backspinRpm * spinLieFactor);
    const sidespinRpm = Math.round(launch.sidespinRpm * spinLieFactor);
    const elev = putt ? Math.max(0, launch.launchAngle) : Math.max(kids ? 0.24 : 0.035, launch.launchAngle);
    const horiz = Math.cos(elev) * spd;
    const localVx = Math.sin(launch.direction) * horiz;
    const localVy = Math.sin(elev) * spd;
    const localVz = -Math.cos(launch.direction) * horiz;
    // Rotate launch velocity by current aimHeading
    const cosH = Math.cos(this.aimHeading);
    const sinH = Math.sin(this.aimHeading);
    const vel = { x: localVx * cosH - localVz * sinH, y: localVy, z: localVx * sinH + localVz * cosH };
    const spin = { x: 0, y: 0, z: 0 };
    if (putt) {
      // rolling from the first centimetre
      vel.y = 0;
      const sp = Math.hypot(vel.x, vel.z) || 1;
      spin.x = (vel.z / sp) * (sp / 0.021335);
      spin.z = (-vel.x / sp) * (sp / 0.021335);
    } else {
      spinFromLaunch(vel, backspinRpm, sidespinRpm, spin);
    }
    return { assist, launch, surface, lieFactor, backspinRpm, sidespinRpm, vel, spin, putt };
  }

  /** The pace (m/s) that takes a putt from where the ball lies to the cup: the read's, or level ground's for the length it plays. */
  private puttPaceToCup(): number {
    if (this.puttRead) return this.puttRead.speedMs;
    const [pinX, pinZ] = this.field.pinPos;
    const dist = Math.hypot(pinX - this.ballPos.x, pinZ - this.ballPos.z);
    const elev = this.field.sampleHeight(pinX, pinZ) - this.field.sampleHeight(this.ballPos.x, this.ballPos.z);
    const gravity = BASE_GRAVITY * (this.cfg.gravityScale ?? 1.0) * GRAVITY_SCALE[getBallDynamics().gravity];
    return puttPaceMs(puttPlaysLikeM(dist, elev) + 0.3, gravity);
  }

  /**
   * Where a ball leaving with this velocity and spin comes to rest: the flight and the run of
   * stepFlight, without the game round it (no score, no sound, no bonus features; a ball that
   * finds water or leaves the course stops there, and is `lost`).
   */
  private predictRest(
    vel0: { x: number; y: number; z: number },
    spin0: { x: number; y: number; z: number },
    assist: AssistProfile,
    stepS: number = FLIGHT_STEP,
    grid?: Map<number, number>,
    untilLanding = false,
    gridSize = 1,
  ): { x: number; z: number; lost: boolean; wet: boolean; landX?: number; landZ?: number } {
    const gravity = BASE_GRAVITY * (this.cfg.gravityScale ?? 1.0) * GRAVITY_SCALE[getBallDynamics().gravity];
    // (a larger step is the cheap predictor of the click search; the last candidates use the full step)
    const h = stepS;
    const pos = { x: this.ballPos.x, y: this.ballPos.y, z: this.ballPos.z };
    const vel = { ...vel0 };
    const spin = { ...spin0 };
    const acc = { x: 0, y: 0, z: 0 };
    const n = new THREE.Vector3();
    const kids = assist.kidsRules;
    const b = this.field.bounds;
    const limit = (assist.magnet > 0 ? 40 : 24) / Math.min(1, gravity / BASE_GRAVITY);
    // the same trees, met the same way, as when the shot is played
    const trees = this.treesFor(pos, vel0, spin0, assist);
    const size = gridSize;
    const node = (i: number, j: number): number => {
      const k = (i + 10000) * 20000 + (j + 10000);
      let v = grid!.get(k);
      if (v === undefined) { v = this.field.sampleHeight(i * size, j * size); grid!.set(k, v); }
      return v;
    };
    const height = (x: number, z: number): number => {
      if (!grid) return this.field.sampleHeight(x, z);
      const gx = x / size, gz = z / size;
      const i = Math.floor(gx), j = Math.floor(gz);
      const u = gx - i, v = gz - j;
      const a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1);
      return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
    };
    const normal = (x: number, z: number, out: THREE.Vector3): void => {
      if (!grid) { this.field.sampleNormal(x, z, out); return; }
      const gx = x / size, gz = z / size;
      const i = Math.floor(gx), j = Math.floor(gz);
      const u = gx - i, v = gz - j;
      const a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1);
      out.set(-((b - a) * (1 - v) + (d - c) * v) / size, 1, -((c - a) * (1 - u) + (d - b) * u) / size).normalize();
    };
    let settle = 0;
    let knownGround: number | null = null;
    let lost = false;
    let wet = false;
    let landX: number | undefined;
    let landZ: number | undefined;
    for (let t = h; t < limit; t += h) {
      this.clickWork++;
      const ground = knownGround ?? height(pos.x, pos.z);
      stepVelocity(vel, spin, pos.y > ground + 0.2, gravity, h, acc);
      if (pos.y > ground + 0.35 && this.wind.speedMs > 0.05) {
        const wa = computeWindAccel(vel.x, vel.z, this.wind, kids);
        vel.x += wa.ax * h;
        vel.z += wa.az * h;
      }
      if (assist.magnet > 0) {
        steerTowardsPin(vel, this.field.pinPos[0] - pos.x, this.field.pinPos[1] - pos.z, assist.magnet, h, pos.y <= ground + 0.2);
      }
      pos.x += vel.x * h;
      pos.y += vel.y * h;
      pos.z += vel.z * h;
      if (trees && this.treeField) this.treeField.step(pos, vel, spin, trees, h);
      knownGround = height(pos.x, pos.z);
      const groundY = knownGround + 0.15;
      const above = pos.y - groundY;
      // (high in the air nothing below matters: the surface is only asked for near the ground)
      if (above < 3) {
        const surf = this.field.sampleSurface(pos.x, pos.z);
        if (surf === "water" && pos.y <= this.field.waterLevel + 0.16) {
          lost = true;
          wet = true;
          break;
        }
        if (above <= 0.04) {
          normal(pos.x, pos.z, n);
          if (touchesGround(above, vel, n)) {
            pos.y = groundY;
            if (landX === undefined && t > 0.12) {
              landX = pos.x;
              landZ = pos.z;
            }
            // A steep bank: land on the clicked spot; the ball then rolls down naturally.
            if (untilLanding && t > 0.12) return { x: pos.x, z: pos.z, lost: false, wet: false, landX: pos.x, landZ: pos.z };
            contactTurf(vel, spin, n, surf, gravity, h);
          }
        }
      }
      if (pos.x < b.minX + 4 || pos.x > b.maxX - 4 || pos.z < b.minZ + 4 || pos.z > b.maxZ - 4) {
        lost = true;
        break;
      }
      if (t > 0.45 && Math.hypot(vel.x, vel.y, vel.z) < 0.45) {
        settle += h;
        if (settle > 0.55) break;
      } else {
        settle = 0;
      }
    }
    return { x: pos.x, z: pos.z, lost, wet, landX, landZ };
  }

  /**
   * The shot that comes to rest at a spot: the club for the distance (a putt along the ground on the
   * green, a pitch for the short ones, lower and longer with distance), and the ball speed and line
   * found by trying shots out against this hole's ground, wind and the ball's lie. Where that club
   * cannot stop the ball there (water short of the spot, a bank it runs off), a higher and a lower
   * shot are tried as well, and the one that finishes nearest is played.
   */
  private *shotToReachSteps(
    tx: number,
    tz: number,
  ): Generator<void, { ballSpeedMs: number; launchAngle: number; heading: number; missM: number }, void> {
    const dx = tx - this.ballPos.x;
    const dz = tz - this.ballPos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const ux = dx / dist;
    const uz = dz / dist;
    const onGreen = (surf: CourseSurface): boolean => surf === "green" || surf === "fringe";
    const from: CourseSurface = this.getActiveLie().strokes === 0 ? "tee" : this.field.sampleSurface(this.ballPos.x, this.ballPos.z);
    const putt = onGreen(from) && onGreen(this.field.sampleSurface(tx, tz));
    const club = putt ? 0.02 : dist < 70 ? 0.5 : dist < 230 ? 0.5 - ((dist - 70) / 160) * 0.29 : 0.21;
    const keepHeading = this.aimHeading;
    const toWater = !putt && this.field.sampleSurface(tx, tz) === "water";
    const bankSlope = !putt && !toWater
      ? Math.hypot(this.field.sampleHeight(tx + 1, tz) - this.field.sampleHeight(tx - 1, tz), this.field.sampleHeight(tx, tz + 1) - this.field.sampleHeight(tx, tz - 1)) / 2
      : 0;
    const onBank = bankSlope > 0.2;
    this.clickOnBank = onBank;
    const gravity = BASE_GRAVITY * (this.cfg.gravityScale ?? 1.0) * GRAVITY_SCALE[getBallDynamics().gravity];
    type Tried = { ballSpeedMs: number; launchAngle: number; heading: number; missM: number; along: number; side: number; lost: boolean; wet: boolean; restM?: number; landM?: number; rollM?: number };
    const baseHeading = Math.atan2(dx, -dz);
    const good = Math.max(0.3, dist * 0.004);
    // Budgets count simulated work, so the same click gives the same shot when the computer is loaded.
    // One unit is one simulation step. The grid search has its own budget, leaving the rest for
    // checking candidates on the exact ground.
    this.clickWork = 0;
    const overBudget = (): boolean => this.clickGridTrials >= FantasyCourseMode.CLICK_GRID_TRIALS || this.clickWork >= 80000;
    // Exact checks get their own budget, whatever the grid search used.
    let exactStart: number | null = null;
    const exactWork = (): number => exactStart === null ? 0 : this.clickWork - exactStart;
    const timeLeft = (): boolean => exactWork() < FantasyCourseMode.CLICK_WORK_LIMIT;
    this.clickGridTrials = 0;

    // one trial flight; the caller yields after each, so the search can be spread over frames
    const tried: Tried[] = [];
    const grid = new Map<number, number>();
    const trial = (ballSpeedMs: number, launchAngle: number, heading: number, full = false): Tried => {
      if (!full) this.clickGridTrials++;
      this.aimHeading = heading;
      const prep = this.launchOf({ speed: 0, direction: 0, loft: 0, ballSpeedMs, launchAngle }, true);
      // cheap predictor (half the steps) while searching; the full step for the last candidates
      const rest = this.predictRest(prep.vel, prep.spin, prep.assist, full ? FLIGHT_STEP : FLIGHT_STEP * 2, full ? undefined : grid, onBank, putt ? 0.5 : 1);
      const rx = rest.x - this.ballPos.x;
      const rz = rest.z - this.ballPos.z;
      const along = rx * ux + rz * uz;
      const side = rx * -uz + rz * ux;
      // a click on water: the ball should splash there, so where it enters the water is what counts
      if (toWater) {
        const out = { ballSpeedMs, launchAngle, heading, along, side, wet: rest.wet, lost: false, missM: rest.wet ? Math.hypot(along - dist, side) : 1e6 + Math.hypot(along - dist, side) };
        if (!full) tried.push(out);
        this.noteClickBest(out);
        return out;
      }
      // (a ball in the water or off the course has not reached anything)
      const out = { ballSpeedMs, launchAngle, heading, along, side, wet: rest.wet, lost: rest.lost, missM: rest.lost ? 1e6 + Math.abs(along - dist) : Math.hypot(along - dist, side) };
      if (!full) tried.push(out);
      this.noteClickBest(out);
      return out;
    };

    // Exact ground, full step: the flight the ball will really make. restM is the distance from
    // where it stops to the click, landM from where it first lands, rollM between those two.
    const exact = (ballSpeedMs: number, launchAngle: number, heading: number, landing = false): Tried => {
      this.clickTrials = (this.clickTrials ?? 0) + 1;
      this.aimHeading = heading;
      const prep = this.launchOf({ speed: 0, direction: 0, loft: 0, ballSpeedMs, launchAngle }, true);
      const rest = this.predictRest(prep.vel, prep.spin, prep.assist, FLIGHT_STEP, undefined, landing, 1);
      const rx = rest.x - this.ballPos.x;
      const rz = rest.z - this.ballPos.z;
      const along = rx * ux + rz * uz;
      const side = rx * -uz + rz * ux;
      const lx = (rest.landX ?? rest.x) - tx;
      const lz = (rest.landZ ?? rest.z) - tz;
      const landM = Math.hypot(lx, lz);
      const rollM = Math.hypot(rest.x - (rest.landX ?? rest.x), rest.z - (rest.landZ ?? rest.z));
      let missM: number;
      if (toWater) missM = rest.wet ? Math.hypot(along - dist, side) : 1e6 + Math.hypot(along - dist, side);
      else missM = rest.lost ? 1e6 + Math.abs(along - dist) : Math.hypot(along - dist, side);
      const out: Tried = { ballSpeedMs, launchAngle, heading, along, side, wet: rest.wet, lost: toWater ? false : rest.lost, missM, restM: Math.hypot(rest.x - tx, rest.z - tz), landM, rollM };
      if (!landing) this.noteClickExact(out, toWater);
      else if (!out.lost && (!this.clickBestLanding || out.missM < this.clickBestLanding.missM)) this.clickBestLanding = out;
      return out;
    };

    try {
      // 1. the club for the distance, speed by bisection, line corrected for wind and slope
      let best: Tried | null = null;
      const consider = (r: Tried): void => {
        if (!best || r.missM < best.missM) best = r;
      };
      const solveLoft = function* (launchAngle: number): Generator<void, void, void> {
        let heading = baseHeading;
        const search = function* (lo: number, hi: number, steps: number): Generator<void, void, void> {
          for (let i = 0; i < steps; i++) {
            const mid = (lo + hi) / 2;
            const r = trial(mid, launchAngle, heading);
            yield;
            consider(r);
            if (!r.lost && Math.abs(r.along - dist) < 0.12) return;
            if (r.along > dist) hi = mid;
            else lo = mid;
          }
        };
        const guess = putt ? Math.sqrt(dist * 2.2) + 0.6 : Math.sqrt((dist * gravity) / Math.sin(2 * Math.max(0.24, launchAngle))) * 1.2;
        let hi = Math.min(90, guess * 2);
        let top = trial(hi, launchAngle, heading);
        yield;
        if (top.along < dist && hi < 90) {
          hi = 90;
          top = trial(90, launchAngle, heading);
          yield;
        }
        consider(top);
        if (top.along > dist) yield* search(0.4, hi, 12);
        for (let round = 0; round < 2; round++) {
          const b: Tried = best!;
          if (b.lost || Math.abs(b.side) < 0.25) break;
          heading = b.heading - Math.atan2(b.side, dist);
          yield* search(Math.max(0.4, b.ballSpeedMs * 0.9), Math.min(90, b.ballSpeedMs * 1.1), 6);
        }
      };
      yield* solveLoft(club);
      if (!putt && best!.missM > Math.max(onBank ? 1 : 1.5, dist * 0.015)) {
        for (const other of [0.68, 0.34, 0.2, 0.12]) {
          if (overBudget()) break;
          yield* solveLoft(other);
          if (best!.missM < 1) break;
        }
      }

      // 2. Where the landing slope rolls the ball back (a bank down to water) a harder shot does not
      //    finish further on, and bisection steps over the narrow shot that stops on the spot. A coarse
      //    sweep over speed and loft, then a fine sweep only between coarse shots that end differently.
      // out of reach? checked before the sweep, which cannot help a spot no shot can reach
      const longest = function* (): Generator<void, Tried | null, void> {
        let far: Tried | null = null;
        let farAlong = -Infinity;
        for (const loft of [0.08, 0.12, 0.16, 0.2, 0.25, 0.3, 0.36, 0.44, 0.54, 0.66]) {
          const r = trial(90, loft, baseHeading);
          yield;
          if (!r.lost && !r.wet && r.along > farAlong && Math.abs(r.side) < Math.max(6, r.along * 0.08)) {
            farAlong = r.along;
            far = r;
          }
        }
        return far;
      };
      const tol = onBank ? 1 : Math.max(0.3, dist * 0.02);
      let beyondReach = false;
      if (!putt && !toWater && best!.missM > tol) {
        const far = yield* longest();
        if (far && far.along < dist - tol) {
          beyondReach = true;
          best = far;
        }
      }
      if (!putt && !beyondReach && best!.missM > tol) {
        const heading = best!.heading;
        const lofts = [0.08, 0.12, 0.16, 0.22, 0.3, 0.4, 0.52, 0.66];
        for (const loft of lofts) {
          let prev: Tried | null = null;
          if (overBudget()) break;
          for (let v = 6; v <= 90; v += 7) {
            if (overBudget()) break;
            const r = trial(v, loft, heading);
            yield;
            consider(r);
            // (a narrow shot that stops on a bank between two that roll into the water: look between them)
            const nearTarget = prev && Math.min(Math.abs(prev.along - dist), Math.abs(r.along - dist)) < 30;
            if (prev && (prev.lost !== r.lost || prev.wet !== r.wet || Math.abs(prev.along - r.along) > 25 || (nearTarget && (prev.lost || r.lost)))) {
              for (let vv = prev.ballSpeedMs + 1; vv < v && !overBudget(); vv += 1) {
                const m = trial(vv, loft, heading);
                yield;
                consider(m);
              }
            }
            prev = r;
            if (best!.missM < good) break;
          }
          if (best!.missM < good) break;
        }
        // fine speed steps around the best one found
        if (best!.missM > good) {
          const b: Tried = best!;
          for (let v = Math.max(0.4, b.ballSpeedMs - 1.5); v <= Math.min(90, b.ballSpeedMs + 1.5); v += 0.25) {
            const r = trial(v, b.launchAngle, b.heading);
            yield;
            consider(r);
          }
        }
      }

      // Check the putt on the exact ground and correct it there if the fast grid was off.
      if (putt) {
        const checked = trial(best!.ballSpeedMs, best!.launchAngle, best!.heading, true);
        yield;
        let bestExact = checked;
        let last = checked;
        for (let i = 0; i < 5 && bestExact.missM > 0.2 && timeLeft(); i++) {
          const ratio = last.lost || last.along <= 0 ? 1 : Math.sqrt(Math.max(0.25, Math.min(4, dist / last.along)));
          const speed = Math.max(0.4, last.ballSpeedMs * (1 + (ratio - 1) * 0.85));
          const heading = last.lost ? last.heading : last.heading - Math.atan2(last.side, dist);
          last = trial(speed, checked.launchAngle, heading, true);
          yield;
          if (last.missM < bestExact.missM) bestExact = last;
        }
        best = bestExact;
      }

      // Check the chosen shot on the exact ground. The grid search is fast but can misjudge the roll
      // near a fringe or slope; if the exact miss is outside 0.8 of the tolerance, search locally
      // around the best few candidates, including low shots and headings up to 6 degrees off.
      let chosen: Tried = best!;
      if (!putt) exactStart = this.clickWork;
      if (!putt) {
        const ranked = [...tried].sort((a, c) => a.missM - c.missM);
        const seeds: Tried[] = [];
        for (const c of [chosen, ...ranked]) {
          if (seeds.length >= 4) break;
          if (!seeds.some((q) => Math.abs(q.ballSpeedMs - c.ballSpeedMs) < 0.05 && Math.abs(q.launchAngle - c.launchAngle) < 0.005 && Math.abs(q.heading - c.heading) < 0.002)) seeds.push(c);
        }
        const accept = 0.8 * (dist < 20 ? 1.5 : Math.max(1.5, dist * 0.02));
        let bestExact: Tried | null = null;
        const exactSeeds: Tried[] = [];
        for (const c of seeds) {
          // The chosen shot is always checked on the exact ground at least once.
          if (c !== seeds[0] && !timeLeft()) break;
          const r = exact(c.ballSpeedMs, c.launchAngle, c.heading, onBank);
          yield;
          if (beyondReach && (r.lost || r.wet)) continue;
          exactSeeds.push(r);
          if (!bestExact || r.missM < bestExact.missM) bestExact = r;
          if (bestExact.missM <= accept) break;
        }
        if (bestExact) chosen = bestExact;

        // On a steep bank, try several launch angles straight at the click on the exact ground.
        // The grid can be well off on sculpted slopes; correct each angle's speed from its landing.
        if (onBank && chosen.missM > accept && timeLeft()) {
          bankLanding: for (const loft of [0.6, 0.4, 0.25, 0.3, 0.5, 0.7, 0.35, 0.2, 0.15, 0.1]) {
            let heading = baseHeading;
            let v = Math.min(90, Math.max(0.4, Math.sqrt((dist * gravity) / Math.sin(2 * Math.max(0.2, loft)))));
            let lo = 0.4, hi = 90;
            for (let i = 0; i < 6; i++) {
              // Keep part of the budget for the sideways local search and the bank's rest search.
              if (!timeLeft() || exactWork() >= FantasyCourseMode.CLICK_WORK_LIMIT * 0.6) break bankLanding;
              const r = exact(v, loft, heading, true);
              yield;
              if (!(beyondReach && (r.lost || r.wet)) && r.missM < chosen.missM) chosen = r;
              if (chosen.missM <= accept) break bankLanding;
              if (r.along > dist) hi = v;
              else lo = v;
              let next = r.along > 1 ? v * Math.sqrt(dist / r.along) : (lo + hi) / 2;
              if (lo < hi && (next <= lo || next >= hi)) next = (lo + hi) / 2;
              if (lo >= hi) { lo = 0.4; hi = 90; }
              v = Math.max(0.4, Math.min(90, next));
              if (!r.lost) heading -= 0.8 * Math.atan2(r.side, Math.max(1, r.along));
            }
          }
        }

        if (!toWater && chosen.missM > accept && timeLeft()) {
          const bases = exactSeeds.length ? exactSeeds : seeds;
          const deg = Math.PI / 180;
          // low running shots first: they can reach a spot that a high shot rolls away from
          const variants: { loft: number | null; dh: number; k: number }[] = [];
          // headings and low running shots first, speed tweaks after
          for (const dh of [5, -5, 3, -3, 6, -6, 0, 4, -4, 2, -2]) {
            for (const loft of [0.12, 0.15, null, 0.1, 0.25]) {
              for (const k of onBank ? [1, 0.85, 0.7, 0.6, 1.1] : [0.92, 1, 0.85, 1.08]) {
                if (k === 1 && loft === null && dh === 0) continue;
                variants.push({ loft, dh, k });
              }
            }
          }
          const bestSeed = [...bases].sort((a, c) => a.missM - c.missM)[0];
          search: for (const v of variants) {
            for (const seed of [bestSeed]) {
              if (!timeLeft()) break search;
              const loft = v.loft ?? seed.launchAngle;
              const r = exact(Math.max(0.4, seed.ballSpeedMs * v.k), loft, seed.heading + v.dh * deg, onBank);
              yield;
              if (beyondReach && (r.lost || r.wet)) continue;
              if (r.missM < chosen.missM) chosen = r;
              if (chosen.missM <= accept) break search;
            }
          }
        }

        // A steep bank: landing on the spot is fine, but if the ball then rolls more than about 10 m
        // that confuses the player. Prefer a shot that stops within about 3 m of the click if one exists.
        if (onBank && timeLeft()) {
          const landed = exact(chosen.ballSpeedMs, chosen.launchAngle, chosen.heading, true);
          yield;
          const stopped = exact(chosen.ballSpeedMs, chosen.launchAngle, chosen.heading, false);
          yield;
          if (stopped.missM > 3 && (landed.rollM ?? 0) > 10) {
            let bestRest: Tried = stopped;
            const deg = Math.PI / 180;
            const bases = [chosen, ...seeds];
            restSearch: for (const loft of [null, 0.3, 0.45, 0.6, 0.2, 0.12]) {
              for (const dh of [0, -3, 3, -6, 6]) {
                for (const k of [1, 0.94, 1.06, 0.88, 1.12, 0.8, 1.2]) {
                  for (const seed of bases.slice(0, 2)) {
                    if (!timeLeft()) break restSearch;
                    const r = exact(Math.max(0.4, seed.ballSpeedMs * k), loft ?? seed.launchAngle, seed.heading + dh * deg, false);
                    yield;
                    if (r.lost || r.wet) continue;
                    if (r.missM < bestRest.missM) bestRest = r;
                    if (bestRest.missM <= 2) break restSearch;
                  }
                }
              }
            }
            if (bestRest.missM <= 3) chosen = bestRest;
            else chosen = landed;
          } else if (stopped.missM <= 3) {
            chosen = stopped;
          }
        }
      }
      return { ballSpeedMs: chosen.ballSpeedMs, launchAngle: chosen.launchAngle, heading: chosen.heading, missM: chosen.missM };
    } finally {
      this.aimHeading = keepHeading;
    }
  }

  /** A click shot whose search is still running, spread over frames so no frame stalls. */
  private pendingClickShot: { tx: number; tz: number; it: Generator<void, { ballSpeedMs: number; launchAngle: number; heading: number; missM: number }, void>; timer: ReturnType<typeof setTimeout> | null } | null = null;
  /** Safety cap from click to launch (ms): after it the best shot found so far is played. */
  static readonly CLICK_CAP_MS = 400;
  /** Maximum cheap grid trials before moving on to the exact ground. */
  private static readonly CLICK_GRID_TRIALS = 140;
  /** Maximum simulated steps for the exact-ground part of one click search. */
  private static readonly CLICK_WORK_LIMIT = 160000;
  clickWork = 0;
  clickGridTrials = 0;
  /** Trial flights tried for click shots, for tests. */
  clickTrials = 0;
  private clickBestExact: { ballSpeedMs: number; launchAngle: number; heading: number; missM: number; lost: boolean; wet: boolean } | null = null;
  private clickBestLanding: { ballSpeedMs: number; launchAngle: number; heading: number; missM: number; lost: boolean; wet: boolean } | null = null;
  private clickOnBank = false;

  private noteClickExact(r: { ballSpeedMs: number; launchAngle: number; heading: number; missM: number; lost: boolean; wet: boolean }, toWater: boolean): void {
    if (!toWater && (r.lost || r.wet)) return;
    if (!this.clickBestExact || r.missM < this.clickBestExact.missM) this.clickBestExact = r;
  }
  private clickShotAt = 0;
  private clickBest: { ballSpeedMs: number; launchAngle: number; heading: number; missM: number; lost: boolean; wet: boolean } | null = null;
  private clickBestDry: { ballSpeedMs: number; launchAngle: number; heading: number; missM: number } | null = null;

  private noteClickBest(r: { ballSpeedMs: number; launchAngle: number; heading: number; missM: number; lost: boolean; wet: boolean }): void {
    if (!this.clickBest || r.missM < this.clickBest.missM) this.clickBest = r;
    if (!r.lost && !r.wet && (!this.clickBestDry || r.missM < this.clickBestDry.missM)) this.clickBestDry = r;
  }

  /** Longest slice of click-shot search per frame (ms). */
  private static readonly CLICK_SLICE_MS = 8;

  private advanceClickShot(budgetMs: number): void {
    const p = this.pendingClickShot;
    if (!p) return;
    const t0 = performance.now();
    for (;;) {
      if (performance.now() - this.clickShotAt >= FantasyCourseMode.CLICK_CAP_MS) {
        this.launchBestClickShot();
        return;
      }
      const r = p.it.next();
      if (r.done) {
        this.clearPendingClickShot();
        this.playClickShot(r.value);
        return;
      }
      if (performance.now() - t0 >= budgetMs) return;
    }
  }

  private clearPendingClickShot(): void {
    if (this.pendingClickShot?.timer) clearTimeout(this.pendingClickShot.timer);
    this.pendingClickShot = null;
  }

  /** The cap is reached: play the best shot found so far (a dry one when the best ended in water or out of bounds). */
  private launchBestClickShot(): void {
    const p = this.pendingClickShot;
    if (!p) return;
    this.clearPendingClickShot();
    // Prefer a shot checked on the exact ground; the grid estimate can be off.
    // On a steep bank the checked shots are landing shots.
    const b = (this.clickOnBank ? this.clickBestLanding : null) ?? this.clickBestExact ?? this.clickBest;
    const pick = b && (b.lost || b.wet) && this.clickBestDry && !this.clickBestExact ? this.clickBestDry : b;
    const dx = p.tx - this.ballPos.x;
    const dz = p.tz - this.ballPos.z;
    const dist = Math.hypot(dx, dz);
    this.playClickShot(pick ?? { ballSpeedMs: Math.min(90, Math.max(8, dist * 0.45)), launchAngle: 0.3, heading: Math.atan2(dx, -dz), missM: Infinity });
  }

  /** Play a shot that comes to rest at a spot on the course (a click with the mouse, or a keyboard shot at a clicked spot). */
  private shootAt(tx: number, tz: number): void {
    if (this.inFlight || Math.hypot(tx - this.ballPos.x, tz - this.ballPos.z) < 0.3) return;
    // The search tries many flights; it runs in short slices over the next frames so the click never
    // stalls the game, and the shot is played as soon as the search is done.
    this.clearPendingClickShot();
    this.clickShotAt = performance.now();
    this.clickBest = null;
    this.clickBestDry = null;
    this.clickBestExact = null;
    this.clickBestLanding = null;
    this.clickTrials = 0;
    const it = this.shotToReachSteps(tx, tz);
    // even if frames stall, the cap timer launches the best shot found
    const timer = setTimeout(() => this.launchBestClickShot(), FantasyCourseMode.CLICK_CAP_MS);
    this.pendingClickShot = { tx, tz, it, timer };
    if (this.clickLog) this.clickLog.launched = true;
    this.advanceClickShot(FantasyCourseMode.CLICK_SLICE_MS);
  }

  private playClickShot(shot: { ballSpeedMs: number; launchAngle: number; heading: number; missM: number }): void {
    if (this.inFlight) return;
    this.aimHeading = shot.heading;
    this.exactShot = true;
    try {
      this.onShot({
        speed: Math.min(1, shot.ballSpeedMs / 70),
        direction: 0,
        loft: Math.min(1, shot.launchAngle / 0.45),
        source: "test",
        at: performance.now(),
        ballSpeedMs: shot.ballSpeedMs,
        launchAngle: shot.launchAngle,
      });
    } finally {
      this.exactShot = false;
    }
  }

  onShot(event: ShotEvent): void {
    if (this.inFlight || this.session.roundFinished) return;
    // A ball in water / OB whose Shot Options card is still open takes the standard drop when the
    // next shot is played, so the round never waits on the card.
    this.finishBlockView();
    this.settlePendingHazard(false);
    this.shotOptions = null;
    this.hud.setShotOptions(false);
    const lie = this.getActiveLie();
    if (lie.holed) {
      this.goToNextHole();
      return;
    }

    // A shot from the keyboard at a spot the player has clicked goes to that spot (as a click with
    // the mouse does: see shootAt). What a launch monitor measured is always played as measured.
    if (!this.exactShot && this.aimTarget && event.source === "keyboard") {
      this.shootAt(this.aimTarget.x, this.aimTarget.z);
      return;
    }

    if (this.flyover) this.stopFlyover();
    // A special ball the player has won is played by itself on their next full swing
    const special = this.takeSpecialBall(event);
    const prep = this.launchOf(special ? applySpecialBallToShot(event, special) : event, this.exactShot);
    this.juniorChange = undefined;
    this.guardGreen = prep.assist.kidsRules && prep.putt && prep.surface === "green";
    if (prep.assist.kidsRules && !this.exactShot) {
      const measured = event.rawBallSpeedMs ?? event.ballSpeedMs ?? launchFromShot(event).ballSpeedMs;
      const [px, pz] = this.field.pinPos;
      const dx = px - this.ballPos.x, dz = pz - this.ballPos.z;
      const distance = Math.hypot(dx, dz);
      const green = (x: number, z: number) => this.field.sampleSurface(x, z) === "green";
      const speed = Math.hypot(prep.vel.x, prep.vel.y, prep.vel.z);
      const velocity = (pace: number) => {
        const f = pace / speed;
        return { x: prep.vel.x * f, y: prep.vel.y * f, z: prep.vel.z * f };
      };
      if (speed > 0 && measured > 0) {
        // Share the height samples across the search. Use the same cheap
        // predictor as manual aiming, with smaller cells on short approaches.
        const terrain = new Map<number, number>();
        const pace = prep.putt
          ? juniorPuttSpeed(measured, this.puttPaceToCup(), distance, this.guardGreen
            ? greenExit(this.ballPos.x, this.ballPos.z, prep.vel.x, prep.vel.z, green) : distance + 2)
          : juniorApproachSpeed(measured, speed, event.rawTotalM, distance, greenExit(px, pz, dx, dz, green), (v) => {
              const end = this.predictRest(velocity(v), prep.spin, prep.assist, FLIGHT_STEP * 4, terrain, false, distance < 60 ? .5 : 1);
              return end.lost && !end.wet ? Infinity : Math.hypot(end.x - this.ballPos.x, end.z - this.ballPos.z);
            });
        if (prep.putt) {
          prep.spin.x *= pace / speed;
          prep.spin.z *= pace / speed;
          prep.launch.launchAngle = 0;
        }
        prep.vel = velocity(pace);
        this.juniorChange = Math.round(100 * (pace / measured - 1));
      }
    }
    this.shotBall = special;
    this.shotStuck = false;
    this.shotAssist = special?.magnet
      ? { ...prep.assist, magnet: Math.max(prep.assist.magnet, special.magnet), captureRadiusM: Math.max(prep.assist.captureRadiusM, special.cupRadiusM ?? 0) }
      : prep.assist;
    const launch = prep.launch;
    const currentSurf = prep.surface;
    const lieFactor = prep.lieFactor;
    this.shotStartPos.copy(this.ballPos);
    this.shotStartSurface = currentSurf;
    this.shotHazard = null;
    this.rescue = null;
    this.touchdown = 0;
    this.shotPutt = prep.putt;
    this.shotDropped = false;
    this.hud.hideCommentary();
    this.shotLaunchDirDeg = (launch.direction * 180) / Math.PI;
    this.shotLaunchDeg = (launch.launchAngle * 180) / Math.PI;
    this.shotClub = { speedMph: event.clubSpeedMph, pathDeg: event.clubPathDeg, faceDeg: event.faceAngleDeg, ballMs: event.rawBallSpeedMs ?? event.ballSpeedMs };
    this.shotLm = {
      spinAxisDeg: event.spinAxisDeg,
      attackAngleDeg: event.attackAngleDeg,
      carryM: event.carryDistanceM,
      totalM: event.rawBallSpeedMs !== undefined && this.juniorChange !== undefined ? event.rawTotalM : event.totalDistance,
      dynamicLoftDeg: event.dynamicLoftDeg,
    };
    this.shotDescentDeg = undefined;
    {
      this.shotLaunchSpeedMs = Math.hypot(prep.vel.x, prep.vel.y, prep.vel.z);
    }
    this.shotBackspinRpm = prep.backspinRpm;
    this.shotSidespinRpm = prep.sidespinRpm;
    this.shotLieFactor = lieFactor;
    {
      const activeNow = getActivePlayer(this.session);
      this.mulligan = {
        player: this.session.activePlayerIndex,
        hole: this.field.hole.holeNumber,
        pos: lie.pos.clone(),
        strokes: lie.strokes,
        bonus: lie.bonusPoints,
        shotsTaken: activeNow.shotsTaken,
        score: activeNow.score,
      };
      this.shotOptions = {
        ...this.mulligan,
        pos: lie.pos.clone(),
        aimHeading: this.aimHeading,
        resultPos: lie.pos.clone(),
        hazard: null,
        pending: false,
        turnHeld: false,
      };
    }
    this.shotBallSpeedMs = this.juniorChange === undefined ? launch.ballSpeedMs : this.shotLaunchSpeedMs;
    this.shotPeakY = this.ballPos.y;
    this.shotCarryRecorded = false;
    this.shotCarryM = 0;
    this.shotOfflineM = 0;
    this.aimTarget = null;
    this.aimClick.clear();
    this.ballVel.set(prep.vel.x, prep.vel.y, prep.vel.z);
    this.ballSpin.x = prep.spin.x;
    this.ballSpin.y = prep.spin.y;
    this.ballSpin.z = prep.spin.z;
    this.shotTrees = special?.ghost ? null : this.treesFor(this.ballPos, prep.vel, prep.spin, prep.assist);
    this.safeDropPos.copy(this.ballPos);
    lie.strokes += 1;
    this.inFlight = true;
    // the first shot of a new hole: the previous hole's results have been read
    this.prevHoleResults.firstShot();
    this.hud.hidePreviousHoleResults();
    this.closeZoomCamera();
    this.flightTime = 0;
    this.flightStepLeft = 0;
    this.settleTimer = 0;
    this.waterSkips = 0;
    this.shotBonusPoints = 0;
    this.aimLine.visible = false;
    // (the line drawn on the green was the read of the putt now on its way; the putt draws its own thread)
    this.puttGrid.setPath(null);
    if (prep.putt && this.putting) this.puttGrid.threadStart(this.ballPos.x, this.ballPos.z);
    this.hqTracer.reset();
    this.trailPts.length = 0;
    this.trailPts.push(this.ballPos.clone());
    this.trailLine.visible = false;
    this.tracer.clear();
    this.tracer.setOpacity(1);
    this.tracerFadeTimer = 0;

    this.follow.reset();
    this.blockBurst = undefined;
    this.burstAt = -Infinity;
    // (the thump of a full shot; a putt is watched from three metres, where it was a jolt)
    if (!prep.putt) this.shake.kick(0.18);
    this.updateTelemetry();
    // What the launch monitor measured is known the moment the ball leaves: it is on the panels at
    // once, and what the flight has still to decide (carry, height, offline, total) counts up live.
    this.liveTelemetryTimer = 0;
    this.hud.showShotTelemetry(this.shotTelemetry(true));
  }

  /** The shot's figures as they stand: final once the ball has stopped, or live while it is on its way. */
  private shotTelemetry(live: boolean): ShotTelemetryData {
    const dx = this.ballPos.x - this.shotStartPos.x;
    const dz = this.ballPos.z - this.shotStartPos.z;
    const totalM = Math.hypot(dx, dz);
    const landed = this.shotCarryRecorded;
    const carryM = landed ? this.shotCarryM : totalM;
    // (sideways of the aim line: positive right; fixed where the ball first comes down)
    const offlineM = landed || !live ? this.shotOfflineM : dx * Math.cos(this.aimHeading) + dz * Math.sin(this.aimHeading);
    const [pinX, pinZ] = this.field.pinPos;
    const totalSpinRpm = Math.round(Math.hypot(this.shotBackspinRpm, this.shotSidespinRpm));
    const spinAxisDeg = this.shotLm.spinAxisDeg ?? (totalSpinRpm > 10 ? (Math.atan2(this.shotSidespinRpm, Math.max(1, this.shotBackspinRpm)) * 180) / Math.PI : 0);
    // Raw = unadjusted: the launch monitor's own figure when it sent one, otherwise the played figure
    // with the lie factor and any Kids boost divided back out.
    const rawMs = this.shotClub.ballMs;
    const lie = Math.max(0.55, this.shotLieFactor);
    // Include reductions as well as boosts when estimating a missing reading.
    const speedAdjust =
      rawMs !== undefined && rawMs > 0.5 && this.shotLaunchSpeedMs > 0
        ? Math.max(this.juniorChange === undefined ? 1 : .01, this.shotLaunchSpeedMs / rawMs)
        : lie;
    // carry scales roughly with the square of launch speed
    const rawCarryM = this.shotLm.carryM ?? carryM / (speedAdjust * speedAdjust);
    const rawTotalM = this.shotLm.totalM ?? totalM / (speedAdjust * speedAdjust);
    const shape = !live && totalM > 1.5 ? classifyShotShape({ carryM, offlineM, launchDirDeg: this.shotLaunchDirDeg }) : null;
    return {
      carryM,
      carryRawM: carryM / Math.max(0.55, this.shotLieFactor),
      rawCarryM,
      rawTotalM,
      attackAngleDeg: this.shotLm.attackAngleDeg,
      dynamicLoftDeg: this.shotLm.dynamicLoftDeg,
      descentDeg: landed ? this.shotDescentDeg : undefined,
      totalM,
      juniorChange: this.juniorChange,
      ballSpeedMs: this.shotBallSpeedMs,
      peakM: Math.max(live ? 0 : 0.2, this.shotPeakY - this.shotStartPos.y),
      offlineM,
      shape: shape ? L(shape.sv, shape.en) : undefined,
      toPinM: Math.hypot(this.ballPos.x - pinX, this.ballPos.z - pinZ),
      launchDeg: this.shotLaunchDeg,
      hlaDeg: this.shotLaunchDirDeg,
      backspinRpm: this.shotBackspinRpm,
      sideSpinRpm: this.shotSidespinRpm,
      spinAxisDeg,
      totalSpinRpm,
      clubSpeedMph: this.shotClub.speedMph,
      clubPathDeg: this.shotClub.pathDeg,
      faceAngleDeg: this.shotClub.faceDeg,
      ballSpeedRawMs: this.shotClub.ballMs,
      live: live ? { carry: !landed, peak: !landed, offline: !landed, total: true } : undefined,
    };
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (this.flyover) {
      this.skipFlyoverBack();
      return true;
    }
    if (this.inFlight || !this.builtTerrain) return true;
    if (this.zoomCam.engaged && !this.zoomBlocked()) {
      // explorer camera mode: a drag looks around; only a plain click (no drag) still aims
      this.zoomDrag = { x: event.clientX, y: event.clientY, moved: false, down: event };
      window.addEventListener("pointermove", this.onZoomDragMove);
      window.addEventListener("pointerup", this.onZoomDragEnd);
      window.addEventListener("pointercancel", this.onZoomDragCancel);
      this.setZoomCursor("grabbing");
      return true;
    }
    if (this.cameraPresetIdx === FREE_VIEW && !event.shiftKey) {
      // the free view: a drag turns the camera (and a plain click still aims, when the press ends)
      this.freeDrag = { x: event.clientX, y: event.clientY, moved: false, down: event };
      window.addEventListener("pointermove", this.onFreeDragMove);
      window.addEventListener("pointerup", this.onFreeDragEnd);
      window.addEventListener("pointercancel", this.onFreeDragEnd);
      return true;
    }
    return this.aimAtPointer(event);
  }

  /** Aim at the spot on the course under the pointer (shift: play a test shot at it). */
  private aimAtPointer(event: PointerEvent): boolean {
    if (this.inFlight || !this.builtTerrain) return true;
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const ndc = new THREE.Vector2((event.clientX / vw) * 2 - 1, -(event.clientY / vh) * 2 + 1);
    // While Unreal HQ draws the course, Three.js never renders, and a render is what normally
    // refreshes the camera's world matrix and applies the lateral ball offset (setViewOffset) to
    // its projection. Always sync aspect + offset + matrices before projecting or raycasting.
    this.camera.aspect = vw / vh;
    this.camera.updateProjectionMatrix();
    this.camera.updateWorldMatrix(true, false);
    this.builtTerrain.terrainMesh.updateWorldMatrix(true, false);

    const [pinX, pinZ] = this.field.pinPos;
    const pinY = this.field.sampleHeight(pinX, pinZ);
    const distToPin = Math.hypot(pinX - this.ballPos.x, pinZ - this.ballPos.z);
    let aimedPoint: THREE.Vector3 | null = null;

    if (this.showSkyRoutes()) {
      for (const [x,y,z] of routesFor(this.field.hole.holeNumber)) {
        const pos = new THREE.Vector3(x,y,z);
        const point = pos.clone().project(this.camera);
        const px = (point.x+1)*vw/2, py = (1-point.y)*vh/2;
        const u = vh/1080;
        if (Math.abs(point.z) <= 1 && px >= 88*u && px <= vw-88*u && py >= 160*u
            && onRouteLabel(event.clientX-px, event.clientY-py, vh)) {
          aimedPoint = pos;
          break;
        }
      }
    }

    // 1. Check if the click is on or right beside the flagstick/pin first: clicking a tall flag
    //    on a horizon ridge otherwise shoots a ray over the green onto a far hill or into the sky.
    const pinBaseNdc = new THREE.Vector3(pinX, pinY, pinZ).project(this.camera);
    const pinTopNdc = new THREE.Vector3(pinX, pinY + 3.4, pinZ).project(this.camera);
    if (!aimedPoint && pinBaseNdc.z >= -1 && pinBaseNdc.z <= 1 && pinTopNdc.z >= -1 && pinTopNdc.z <= 1) {
      const ax = (pinBaseNdc.x * 0.5 + 0.5) * vw;
      const ay = (-pinBaseNdc.y * 0.5 + 0.5) * vh;
      const bx = (pinTopNdc.x * 0.5 + 0.5) * vw;
      const by = (-pinTopNdc.y * 0.5 + 0.5) * vh;
      if (distanceToSegment2D(event.clientX, event.clientY, ax, ay, bx, by) <= 32) {
        aimedPoint = new THREE.Vector3(pinX, pinY, pinZ);
      }
    }

    // 2. Otherwise raycast the terrain mesh, with a guaranteed horizon/sky fallback so clicks
    //    never silently fail or overshoot to 1000 m.
    if (!aimedPoint) {
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = terrainClickHits(this.builtTerrain.terrainMesh, this.raycaster);
      const maxTerrainDist = Math.max(distToPin + 120, 420);
      if (hits.length > 0 && Math.hypot(hits[0].point.x - this.ballPos.x, hits[0].point.z - this.ballPos.z) <= maxTerrainDist) {
        aimedPoint = hits[0].point;
      } else {
        const fb = resolvePointerFallback(
          this.raycaster.ray.origin,
          this.raycaster.ray.direction,
          this.ballPos,
          distToPin,
          (x, z) => this.field.sampleHeight(x, z),
        );
        if (fb) aimedPoint = new THREE.Vector3(fb.x, fb.y, fb.z);
      }
    }

    this.finishBlockView();
    if (aimedPoint && Math.hypot(aimedPoint.x - this.ballPos.x, aimedPoint.z - this.ballPos.z) > 4) {
      this.aimTarget = { x: aimedPoint.x, z: aimedPoint.z };
      this.aimHeading = Math.atan2(aimedPoint.x - this.ballPos.x, -(aimedPoint.z - this.ballPos.z));
      this.updateAimLine();
      this.syncCameraToAim();
      this.updateTelemetry();
    }
    // shift + click plays the shot: the ball comes to rest where the mouse clicked
    // plain click: confirm where the aim was set with a reticle + distance that fades out shortly
    // (a Shift+click plays the shot, so there is nothing to confirm)
    // Show the clicked spot at once, also for Shift+click while the shot is being worked out.
    if (aimedPoint && (event.shiftKey || Math.hypot(aimedPoint.x - this.ballPos.x, aimedPoint.z - this.ballPos.z) > 4)) {
      this.showAimClick(aimedPoint.x, aimedPoint.y, aimedPoint.z);
    }
    if (event.shiftKey && aimedPoint) {
      this.clickLog = this.clickLogOn()
        ? { px: event.clientX, py: event.clientY, x: aimedPoint.x, y: aimedPoint.y, z: aimedPoint.z, shift: true, launched: false }
        : null;
      if (this.clickLog) this.logClick("aim");
      this.shootAt(aimedPoint.x, aimedPoint.z);
    } else if (this.clickLogOn() && aimedPoint) {
      this.clickLog = { px: event.clientX, py: event.clientY, x: aimedPoint.x, y: aimedPoint.y, z: aimedPoint.z, shift: false, launched: false };
      this.logClick("aim-only");
    }
    return true;
  }

  /**
   * ?clicklog=1: log each click's pixel, the world point under it, the camera it was read with and
   * where the ball ends, so a click in the Unreal app window can be compared with the drawn scene.
   */
  private clickLog: { px: number; py: number; x: number; y: number; z: number; shift: boolean; launched: boolean } | null = null;
  private clickLogOn(): boolean {
    try {
      return new URLSearchParams(window.location.search).get("clicklog") === "1";
    } catch {
      return false;
    }
  }
  private logClick(stage: string, extra: Record<string, unknown> = {}): void {
    const c = this.clickLog;
    if (!c) return;
    const cam = this.camera;
    console.log(
      "[clicklog]",
      JSON.stringify({
        stage,
        px: Math.round(c.px),
        py: Math.round(c.py),
        inner: [window.innerWidth, window.innerHeight],
        dpr: window.devicePixelRatio,
        point: [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)],
        surf: this.field ? this.field.sampleSurface(c.x, c.z) : null,
        cam: cam.position.toArray().map((v) => +v.toFixed(2)),
        fov: cam.fov,
        aspect: +cam.aspect.toFixed(4),
        view: cam.view ? { enabled: cam.view.enabled, offsetX: +cam.view.offsetX.toFixed(1), fullWidth: cam.view.fullWidth } : null,
        ...extra,
      }),
    );
  }

  /** Animated confirmation reticle with the distance from the ball, at a clicked world point. */
  private showAimClick(x: number, y: number, z: number): void {
    if (!this.field) return;
    const distM = Math.hypot(x - this.ballPos.x, z - this.ballPos.z);
    const ballGroundY = this.field.sampleHeight(this.ballPos.x, this.ballPos.z);
    const elevM = this.field.sampleHeight(x, z) - ballGroundY;
    // horizontal distance left from the clicked point to the flagstick
    const [pinX, pinZ] = this.field.pinPos;
    const toPinM = Math.hypot(pinX - x, pinZ - z);
    this.aimClick.show({ x, y: y + 0.05, z }, distM, elevM, getLocale() !== "en", performance.now(), toPinM);
  }

  /** Keep the confirmation reticle on its 3D spot while the camera turns onto the new aim. */
  /** Swingworld HQ draws the 3D course: its own HUD draws the world-locked markers on the rendered frame. */
  private hqDrawsMarkers(): boolean {
    return typeof document !== "undefined" && document.documentElement.classList.contains("hq-overlay-active");
  }

  private updateAimClickMarker(): void {
    // In HQ the HTML copy would be composited a few frames away from the Unreal picture and slide
    // over the turf while the camera turns; Unreal draws it instead (see hqFrame markers).
    this.aimClick.setDomHidden(this.hqDrawsMarkers());
    if (!this.aimClick.active) return;
    if (this.flyover || this.session.roundFinished) {
      this.aimClick.clear();
      return;
    }
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    this.aimClick.update((w) => {
      this.camera.aspect = vw / vh;
      this.camera.updateProjectionMatrix();
      this.camera.updateWorldMatrix(true, false);
      const ndc = new THREE.Vector3(w.x, w.y, w.z).project(this.camera);
      if (ndc.z < -1 || ndc.z > 1) return null;
      return { x: (ndc.x * 0.5 + 0.5) * vw, y: (-ndc.y * 0.5 + 0.5) * vh };
    });
  }

  /** A round is under way once a shot has been played, until the last hole is finished. */
  /**
   * The trees a shot can meet, and the hole's set pieces (holeSetPieces.ts): none on the family rules
   * nor in the children's profile (Barn), whatever a player's level: a child's ball flies through the
   * wood, the giant trunks, the walls and the gates. Otherwise the dice are seeded from the shot
   * itself, so that trying a shot out and playing it end the same.
   */
  private treesFor(pos: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }, spin: { x: number; y: number; z: number }, assist: AssistProfile): TreeShot | null {
    // Shared by the aiming simulation and the live shot. Breakable trees
    // never transfer an impulse, even for an adult without assistance.
    if (this.visualStyle === "block") return null;
    if (!this.treeField || this.treeField.count === 0 || assist.kidsRules) return null;
    return newTreeShot(treeShotSeed(pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, spin.x, spin.y, spin.z));
  }

  /**
   * The special ball the player whose turn it is plays this swing with, taken out of their bag: only
   * on a full swing (not on or by the green, not a chip, not a tap, not a shot aimed with the mouse).
   */
  private takeSpecialBall(event: ShotEvent): SpecialBall | null {
    if (this.exactShot) return null;
    const surface = this.getActiveLie().strokes === 0 ? "tee" : this.field.sampleSurface(this.ballPos.x, this.ballPos.z);
    const toPin = Math.hypot(this.field.pinPos[0] - this.ballPos.x, this.field.pinPos[1] - this.ballPos.z);
    if (surface === "green" || surface === "fringe" || toPin < 60 || (event.ballSpeedMs ?? 99) < 8) return null;
    const ball = specialBall(takeBall(this.session.activePlayerIndex));
    if (!ball) return null;
    this.hud.showCallout(`${ball.icon} ${ball.sv}!`, `${ball.icon} ${ball.en}!`);
    if (ball.coins) this.ctx.reward?.({ seat: this.session.activePlayerIndex, coins: ball.coins });
    return ball;
  }

  /**
   * Skins and hole play (Round Settings): who took the hole that has just been played out.
   * Returns whether there was something to say (false in stroke play).
   */
  private scoreFormatHole(): boolean {
    if (this.formatOf !== this.session) {
      this.formatOf = this.session;
      this.formatState = newFormatState(getRoundSetup().format, this.session.players.length);
    }
    const state = this.formatState;
    if (!state || state.format === "stroke") return false;
    const result = scoreHole(state, this.playerLies.map(l => l.strokes),
      this.session.players.map(p => p.received?.[this.session.currentHole] ?? 0));
    this.session.holesWon = state.won;
    const line = holeLine(state, result, this.session.players.map((p) => p.name));
    if (result.winner !== null) this.ctx.reward?.({ seat: result.winner, coins: 2 * result.worth });
    // said once the score of the last putt has been read
    window.setTimeout(() => {
      try {
        this.hud.showCallout(line.sv, line.en);
      } catch {
        // the round was left meanwhile
      }
    }, 1500);
    return true;
  }

  private onTreeHit(hit: TreeHit): void {
    this.ctx.audio.treeHit(hit === "trunk" ? "trunk" : "canopy");
    if (hit === "trunk") this.hud.showCallout("I stammen! 🌳", "Off the trunk! 🌳");
    else this.hud.showCallout("I grenarna! 🍃", "Into the branches! 🍃");
  }

  /** Whose swing the next one is: the saved player in that seat is the one it is measured and paid for. */
  activeSeat(): number {
    return this.session?.activePlayerIndex ?? 0;
  }

  seatCount(): number {
    return this.session?.players.length ?? 1;
  }

  hasUnfinishedPlay(): boolean {
    if (this.session.roundFinished) return false;
    if (this.playerLies.some((lie) => lie.strokes > 0)) return true;
    return this.session.players.some((p) => p.strokesByHole.some((n) => n > 0));
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: !this.inFlight, shot: !this.inFlight };
  }

  update(dt: number): void {
    this.updateCourse(dt);
    this.hud.layoutGolfHud();
    const a = this.currentFade();
    if (a !== this.fadeShown || a > 0) {
      this.fadeShown = a;
      this.hud.setFlyoverFade(this.hqDrawsMarkers() ? 0 : a);
    }
  }

  // Native terrain lands over 4.65 s. Show the approach from above without
  // changing the aim or stealing a shot. The web renderer assembles tree pieces.
  private blockViewAge = -1;

  private beginBlockView(): void {
    this.blockViewAge = -1;
    if (this.visualStyle !== "block" || this.inFlight || !this.standingOnTee() ||
        typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    this.blockViewAge = 0;
    if (!this.hqDrawsMarkers()) this.builtFoliage?.pieces?.beginArrival(this.ballPos,this.aimHeading);
    this.stepBlockView(0);
  }

  private finishBlockView(): void {
    if (this.blockViewAge < 0) return;
    this.blockViewAge = -1;
    this.builtFoliage?.pieces?.finishArrival();
    this.camera.position.copy(this.camTargetPos);
    this.camCurrentLook.copy(this.camLookAt);
    this.camera.lookAt(this.camCurrentLook);
  }

  private stepBlockView(dt:number): void {
    if (this.flyover || this.zoomCam.engaged || this.inFlight || !this.standingOnTee()) return this.finishBlockView();
    if (!this.ctx.overlay?.courseLoadingShown && !document.hidden &&
        document.querySelector<HTMLElement>("[data-hq-curtain]")?.style.display !== "block") this.blockViewAge += dt;
    if (this.blockViewAge >= 4.65) return this.finishBlockView();
    this.builtFoliage?.pieces?.arrive(this.blockViewAge);
    const t = this.blockViewAge/4.65;
    const blend = 1-THREE.MathUtils.smoothstep(t,.06,1);
    const dx = Math.sin(this.aimHeading), dz = -Math.cos(this.aimHeading);
    const side = Math.sin(Math.PI*t)*8;
    this.camera.position.set(this.ballPos.x-14*dx-side*dz,this.ballPos.y+33,this.ballPos.z-14*dz+side*dx)
      .lerp(this.camTargetPos,1-blend);
    this.camCurrentLook.set(this.ballPos.x+dx*62,this.ballPos.y+4,this.ballPos.z+dz*62)
      .lerp(this.camLookAt,1-blend);
    this.camera.lookAt(this.camCurrentLook);
  }

  private updateCourse(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    if (this.fadeRelease > 0) this.fadeRelease = Math.max(0, this.fadeRelease - clampedDt / 0.3);
    if (this.pendingClickShot) this.advanceClickShot(FantasyCourseMode.CLICK_SLICE_MS);
    this.elapsed += clampedDt;

    this.builtTerrain?.update(this.elapsed, this.wind.dirRad, this.wind.speedMs);
    if (this.elapsed >= this.warmAt && !this.inFlight) this.warmOtherLook();
    if (!this.inFlight && this.tracerFadeTimer > 0) {
      this.tracerFadeTimer -= clampedDt;
      if (this.tracerFadeTimer < TRACER_GOES_S) {
        this.tracer.setOpacity(Math.max(0, this.tracerFadeTimer / TRACER_GOES_S));
      }
    }
    this.builtFoliage?.update(this.elapsed);
    this.blades.update(this.elapsed);
    if (this.greenSurvey && this.builtTerrain && this.puttGridOn !== this.builtTerrain) {
      // (another look is on screen: its ground is drawn with another mesh)
      this.puttGridOn = this.builtTerrain;
      this.puttGrid.drape(planeMeshGround(this.builtTerrain.terrainMesh));
    }
    if (this.visualStyle === "realistic") {
      realisticView.wind = Math.max(0.25, Math.min(1.1, 0.3 + this.wind.speedMs * 0.09));
      realisticView.windDir.set(Math.sin(this.wind.dirRad), -Math.cos(this.wind.dirRad));
    }
    this.fx.update(clampedDt);

    if (this.nextHoleTimer > 0) {
      this.nextHoleTimer -= clampedDt;
      if (this.nextHoleTimer <= 0) {
        this.goToNextHole();
      }
    }

    if (this.inFlight) {
      const pieces = this.visualStyle === "block" && !this.hqDrawsMarkers() ? this.builtFoliage?.pieces : undefined;
      if (pieces) this.blockFrom.copy(this.ballPos);
      this.stepFlight(clampedDt);
      pieces?.cut(this.blockFrom, this.ballPos);
      // (the panels follow the ball some fifteen times a second: enough to read as counting)
      this.liveTelemetryTimer -= clampedDt;
      if (this.inFlight && this.liveTelemetryTimer <= 0) {
        this.liveTelemetryTimer = 0.066;
        this.hud.showShotTelemetry(this.shotTelemetry(true));
      }
      // (the active player's "distance left" in the player stack counts down with the ball, every frame)
      if (this.inFlight && this.field) {
        const [livePinX, livePinZ] = this.field.pinPos;
        this.hud.setLiveDistanceToPin(Math.hypot(livePinX - this.ballPos.x, livePinZ - this.ballPos.z));
      }
    }

    // The putting grid keeps clear of the ball where it is drawn, and a rolling putt draws its thread to it
    if (!this.greenSurvey && this.elapsed >= this.surveyDue && !this.inFlight && this.builtTerrain) this.surveyHoleGreen();
    const ball = this.drawnBall();
    this.puttGrid.setBall(ball.x, ball.z);
    if (this.inFlight && this.shotPutt) this.puttGrid.threadTo(ball.x, ball.z);
    this.puttGrid.update(clampedDt);

    if (this.flyover && !this.inFlight) {
      this.restoreZoomBase();
      this.zoomCam.snap();
      this.hqTracer.reset();
      this.hqPuttGrid.update(clampedDt, this.elapsed, false, this.field, this.ballPos, this.camera);
      this.stepFlyover(clampedDt);
      return;
    }

    // (the zoom camera is laid over the ordinary view at the end of the frame: ease the ordinary one)
    this.restoreZoomBase();

    // Smooth camera tracking
    if (this.inFlight) {
      const distFromStart = Math.hypot(
        this.ballPos.x - this.safeDropPos.x,
        this.ballPos.z - this.safeDropPos.z,
      );
      const blend = this.follow.step(clampedDt, distFromStart);
      const dirX = Math.sin(this.aimHeading);
      const dirZ = -Math.cos(this.aimHeading);
      // (the camera follows the ball as it is drawn: see drawnBall)
      // During a shelf rescue the ball can cross the shot line sideways.
      // Keep the landing in view and track the ball through the direction change.
      const lifting = this.rescue?.shelfLift !== undefined;
      const wide = lifting || (this.visualStyle === "block" && !this.putting);
      const back = lifting ? 31 : wide ? 17 : 10.5;
      const chasePos = this.camChase.set(
        ball.x - dirX * back,
        Math.max(ball.y + (lifting ? 22 : wide ? 8.5 : 4.4), this.field.sampleHeight(ball.x - dirX * (wide ? back : 0), ball.z - dirZ * (wide ? back : 0)) + 3.8),
        ball.z - dirZ * back,
      );
      // A downhill landing can be behind a ridge even if the camera itself clears it.
      if (wide && blend > 0) {
        for (let i = 2; i < 10; ++i) {
          const t = i / 10;
          const ridge = this.field.sampleHeight(ball.x - dirX * back * t, ball.z - dirZ * back * t);
          chasePos.y = Math.max(chasePos.y, ball.y + Math.min(20, (ridge + .45 - ball.y) / t));
        }
      }
      const desired = this.camDesired.copy(this.camTargetPos).lerp(chasePos, blend);
      this.camera.position.lerp(desired, 1 - Math.exp(-5.5 * clampedDt));
      // Lead toward the shelf without losing the ball on a long return.
      const focus = this.camDesired.copy(ball);
      if (lifting && this.rescue) {
        const lead = Math.min(.45, 7 / Math.max(1, ball.distanceTo(this.rescue.to)));
        focus.lerp(this.rescue.to, lead);
      }
      this.camCurrentLook.lerp(focus, 1 - Math.exp(-(lifting ? 19 : 7.5) * clampedDt));
    } else {
      this.camera.position.lerp(this.camTargetPos, 1 - Math.exp(-3.8 * clampedDt));
      this.camCurrentLook.lerp(this.camLookAt, 1 - Math.exp(-4.2 * clampedDt));
    }

    if (this.blockViewAge >= 0) this.stepBlockView(clampedDt);
    this.shake.update(clampedDt);
    const sh = this.shake.offset;
    this.camera.position.add(sh);
    this.camera.lookAt(this.camCurrentLook);
    this.camera.position.sub(sh);
    this.applyZoomCamera(clampedDt);
    this.updatePinBeaconOverlay();
    if (this.field?.hole.skyIslands || this.routeTags.length) this.updateSkyRoutes();
    this.updateAimClickMarker();
    this.hqPuttGrid.update(clampedDt, this.elapsed, this.putting && this.greenGridOn && !this.flyover && !this.session.roundFinished, this.field, this.drawnBall(), this.camera, this.greenSurvey);
    this.hqTracer.update(clampedDt, this.ballPos, this.inFlight, this.camera, this.field ? this.field.sampleHeight(this.ballPos.x, this.ballPos.z) : this.ballPos.y, !!this.flyover || this.session.roundFinished);
  }

  private touchdown = 0;
  private rescueOutline?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private rescueRing?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly routeTags: HTMLDivElement[] = [];
  // The study labels and their click targets must always agree in both renderers.
  private readonly studyRoutes = !!import.meta.env?.DEV && typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("studyRoutes") === "1";

  private showSkyRoutes(): boolean {
    return this.studyRoutes && !!this.field?.hole.skyIslands && !this.inFlight && !this.flyover && !this.session.roundFinished
      && this.standingOnTee() && Math.abs(this.ballPos.z) < 6
      && Math.hypot(this.camera.position.x, this.camera.position.z) < 30;
  }

  private updateSkyRoutes(): void {
    if (typeof document === "undefined") return;
    if (!this.showSkyRoutes() || this.hqDrawsMarkers()) {
      for (const tag of this.routeTags.splice(0)) tag.remove();
      return;
    }
    const w = window.innerWidth, h = window.innerHeight, u = h/1080;
    this.camera.aspect = w/h;
    this.camera.updateProjectionMatrix();
    this.camera.updateWorldMatrix(true, false);
    routesFor(this.field.hole.holeNumber).forEach(([x,y,z],i) => {
      let tag = this.routeTags[i];
      if (!tag) {
        tag = this.routeTags[i] = document.createElement("div");
        tag.className = "sky-route";
        tag.style.cssText = "position:fixed;left:0;top:0;z-index:3;pointer-events:none;transform-origin:top left;width:164px;height:104px;box-sizing:border-box;border:4px solid;background:#09152cf5;text-align:center;font:700 20px/30px system-ui;white-space:pre";
        tag.style.color = i ? "#ffcd48" : "#62ffd3";
        document.body.append(tag);
      }
      const p = new THREE.Vector3(x,y,z).project(this.camera);
      const px = (p.x+1)*w/2, py = (1-p.y)*h/2;
      tag.hidden = Math.abs(p.z)>1 || px<88*u || px>w-88*u || py<160*u;
      if (tag.hidden) return;
      const [gx,gz] = this.field.pinPos;
      const left = Math.round(Math.hypot(gx-x,gz-z));
      const title = this.field.hole.par === 3 ? (i ? "GREEN" : L("KORT","SHORT")) : i ? L("HÖG Ö","HIGH") : L("BRED Ö","WIDE");
      const label = title+"  -"+Math.round(this.ballPos.y-y)+" m\n"+Math.round(Math.hypot(x,z))+" m\n"+left+L(" m kvar"," m left");
      if (tag.textContent !== label) tag.textContent = label;
      tag.style.transform = "translate("+(px-82*u)+"px,"+(py-142*u)+"px) scale("+u+")";
    });
  }

  private pinMarkerShown(): boolean {
    if (!this.field || this.session.roundFinished) return false;
    const [pinX, pinZ] = this.field.pinPos;
    const dist = Math.hypot(pinX - this.ballPos.x, pinZ - this.ballPos.z);
    const onGreen = this.field.sampleSurface(this.ballPos.x, this.ballPos.z) === "green";
    return pinMarkerVisible(dist, onGreen, !!this.flyover);
  }

  private readonly pinClip = new THREE.Vector4();
  private readonly pinViewProjection = new THREE.Matrix4();

  private projectPin(x: number, y: number, z: number, vw: number, vh: number): { x: number; y: number; behind: boolean } {
    const v = this.pinClip.set(x, y, z, 1).applyMatrix4(this.pinViewProjection);
    // Near the camera plane keep the direction finite; the placement mirrors it when behind.
    const w = Math.abs(v.w) < 1e-4 ? (v.w < 0 ? -1e-4 : 1e-4) : v.w;
    return { x: (v.x / w) * 0.5 * vw + vw / 2, y: (-v.y / w) * 0.5 * vh + vh / 2, behind: v.w <= 0 };
  }

  /** Web view: one screen-space flag marker, clamped to the edge and clear of the HUD.
   *  Unreal draws the same marker on its own rendered frame (hqMarkers), so it stays glued to the flag. */
  private updatePinBeaconOverlay(): void {
    this.minimap.setRecovering(this.rescue?.shelfLift !== undefined);
    this.builtTerrain?.useScreenBeacon();
    if (!this.field || typeof document === "undefined" || this.rescue?.shelfLift !== undefined || this.hqDrawsMarkers() || !this.pinMarkerShown()) {
      this.hud.setPinMarker(null);
      return;
    }
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    this.camera.aspect = vw / vh;
    this.camera.updateProjectionMatrix();
    this.camera.updateWorldMatrix(true, false);
    this.pinViewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const [pinX, pinZ] = this.field.pinPos;
    const pinY = this.field.sampleHeight(pinX, pinZ);
    const dist = Math.hypot(pinX - this.ballPos.x, pinZ - this.ballPos.z);
    const elevDelta = this.inFlight
      ? pinY - (this.ballPos.y - 0.14)
      : pinY - this.field.sampleHeight(this.ballPos.x, this.ballPos.z);
    const top = this.projectPin(pinX, pinY + 5.0, pinZ, vw, vh);
    const base = this.projectPin(pinX, pinY, pinZ, vw, vh);
    const fmt = formatPinBeacon(dist, elevDelta, getLocale() !== "en");
    this.hud.setPinMarker({
      W: vw, H: vh,
      x: top.x, y: top.y, behind: top.behind,
      baseX: base.x, baseY: base.y, baseBehind: base.behind,
      distText: fmt.distText, elevDir: fmt.elevDir, elevText: fmt.elevText,
      flyCameraToPinM: this.flyover ? Math.hypot(pinX - this.camera.position.x, pinZ - this.camera.position.z) : undefined,
    });
  }

  /** HUD panels for Unreal to keep its flag marker clear of (normalised 0..1). */
  hqHudPanels(): number[][] {
    if (typeof window === "undefined") return [];
    const W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight);
    return this.hud.hudPanelRects().map((p) => [
      Math.round(p.l / W * 10000) / 10000, Math.round(p.t / H * 10000) / 10000,
      Math.round(p.r / W * 10000) / 10000, Math.round(p.b / H * 10000) / 10000,
    ]);
  }

  private rescueJunior(): void {
    const {x,z} = juniorRecovery(this.field, this.ballPos, this.safeDropPos);
    const to = new THREE.Vector3(x, this.field.sampleHeight(x,z)+.15, z);
    const lift = this.field.hole.skyIslands ? shelfLift(this.field, this.ballPos, to) : undefined;
    const distance = this.ballPos.distanceTo(to);
    if (lift !== undefined) {
      this.tracer.clear();
      // Project the same path the ball will actually follow. Leave the
      // endpoint clear for the landing ring.
      const guide = [];
      for (let i=1; i<=RECOVERY_GUIDE.count; i++) {
        const point = new THREE.Vector3();
        sampleShelfRescue(point, this.ballPos, to, lift, RECOVERY_GUIDE.start + i*RECOVERY_GUIDE.step);
        guide.push(point);
      }
      this.tracer.markRecovery(to, guide);
      this.trailPts.length = 0;
      this.trailPts.push(this.ballPos.clone());
      this.hqTracer.reset();
    }
    this.rescue = {from:this.ballPos.clone(), to, elapsed:0, shelfLift:lift,
      duration:lift === undefined ? THREE.MathUtils.clamp(distance/42,.45,1.35)
        : THREE.MathUtils.clamp((distance + lift)/45,.55,2.2)};
    this.ballVel.set(0,0,0);
    this.ballSpin.x = this.ballSpin.y = this.ballSpin.z = 0;
    this.shotDropped = true;
    this.hud.showCallout("Räddad! Inga pliktslag", "Saved! No penalty", true);
  }

  private stepFlight(dt: number): void {
    if (this.rescue) {
      const r = this.rescue;
      r.elapsed += dt;
      const t = Math.min(1,r.elapsed/r.duration);
      if (r.shelfLift !== undefined) {
        sampleShelfRescue(this.ballPos, r.from, r.to, r.shelfLift, t);
        this.tracer.advanceRecovery(t);
        if (this.trailPts[this.trailPts.length-1].distanceToSquared(this.ballPos) > .25) {
          this.trailPts.push(this.ballPos.clone());
          this.tracer.updatePoints(this.trailPts);
        }
      } else {
        this.ballPos.lerpVectors(r.from,r.to,t*t*(3-2*t));
        this.ballPos.y += 4*t*(1-t)*Math.min(15,2+r.from.distanceTo(r.to)*.2);
      }
      this.ballMesh.position.copy(this.ballPos);
      if (t===1) {
        // A recovery curve is not an aim line for the next shot.
        if (r.shelfLift !== undefined) {
          this.tracer.clear();
          this.hqTracer.reset();
          this.touchdown = performance.now();
        }
        this.rescue=null;
        this.finishShot();
      }
      return;
    }
    const gravity = BASE_GRAVITY * (this.cfg.gravityScale ?? 1.0) * GRAVITY_SCALE[getBallDynamics().gravity] * (this.shotBall?.gravityScale ?? 1);
    // The ball is moved in steps of one length whatever the frame rate (four to a frame at 60 Hz, as
    // before): a shot flies and runs the same on any screen, and a shot tried out beforehand
    // (predictRest) comes to rest where the played one does.
    const h = FLIGHT_STEP;
    this.flightStepLeft += dt;
    const subSteps = Math.min(16, Math.floor(this.flightStepLeft / h + 1e-6));
    this.flightStepLeft -= subSteps * h;

    for (let s = 0; s < subSteps; s++) {
      this.flightTime += h;
      // In the air: gravity, drag and the lift of the ball's spin (thinner air where gravity is
      // weaker, so a Moon shot keeps its shape and simply goes further). On the ground: gravity
      // only — the contact with the turf below does the rest.
      const aloft = this.ballPos.y > this.field.sampleHeight(this.ballPos.x, this.ballPos.z) + 0.2;
      stepVelocity(this.ballVel, this.ballSpin, aloft, gravity, h, this.flightAcc);
      if (this.ballPos.y > this.field.sampleHeight(this.ballPos.x, this.ballPos.z) + 0.35 && this.wind.speedMs > 0.05) {
        const wa = computeWindAccel(this.ballVel.x, this.ballVel.z, this.wind, this.kidsRules());
        this.ballVel.x += wa.ax * h;
        this.ballVel.z += wa.az * h;
      }
      if (this.ballPos.y > this.shotPeakY) this.shotPeakY = this.ballPos.y;

      // Magnet mode: the ball is drawn towards the flag, in the air and on the ground
      if (this.shotAssist.magnet > 0) {
        const onGround = this.ballPos.y <= this.field.sampleHeight(this.ballPos.x, this.ballPos.z) + 0.2;
        steerTowardsPin(this.ballVel, this.field.pinPos[0] - this.ballPos.x, this.field.pinPos[1] - this.ballPos.z, this.shotAssist.magnet, h, onGround);
      }
      // Sample every physics step, even on a breaking or downhill putt.
      // Settle at the last in-bounds point, before water and hazard logic.
      // Rollout can differ from the forecast after a bounce or a break.
      // Protect approaches only after actual contact on the putting surface.
      if (!this.guardGreen && this.juniorChange !== undefined && this.shotCarryRecorded &&
          this.ballPos.y <= this.field.sampleHeight(this.ballPos.x, this.ballPos.z) + .2 &&
          this.field.sampleSurface(this.ballPos.x, this.ballPos.z) === "green") this.guardGreen = true;
      if (this.guardGreen && this.field.sampleSurface(this.ballPos.x + this.ballVel.x * h, this.ballPos.z + this.ballVel.z * h) !== "green") {
        this.ballVel.set(0, 0, 0);
        this.ballSpin.x = this.ballSpin.y = this.ballSpin.z = 0;
        this.finishShot();
        return;
      }
      this.ballPos.addScaledVector(this.ballVel, h);

      // Trees: a trunk turns the ball, a branch drops it
      if (this.shotTrees && this.treeField) {
        const met = this.treeField.step(this.ballPos, this.ballVel, this.ballSpin, this.shotTrees, h);
        if (met) this.onTreeHit(met);
      }

      // Check interactive fantasy course features
      const vx = this.ballVel.x, vy = this.ballVel.y, vz = this.ballVel.z;
      this.checkFeatureCollisions(h);
      if (this.visualStyle === "block" && (vx !== this.ballVel.x || vy !== this.ballVel.y || vz !== this.ballVel.z)) this.burst("feature");

      // Check water surface
      const surf = this.field.sampleSurface(this.ballPos.x, this.ballPos.z);
      // Once below all floating shelves a descending ball cannot reach
      // another island. Intercept before the long drop to the ocean.
      if (this.shotAssist.kidsRules && surf === "water" &&
          (this.ballPos.y <= this.field.waterLevel + .16 ||
           (this.field.hole.skyIslands && this.ballVel.y <= 0 && this.ballPos.y <= 48))) {
        this.rescueJunior();
        return;
      }
      if (surf === "water" && this.ballPos.y <= this.field.waterLevel + 0.16) {
        this.burst("water");
        const horizSpeed = Math.hypot(this.ballVel.x, this.ballVel.z);
        if ((this.cfg.waterSkipEnabled || this.shotBall?.waterSkips) && horizSpeed > 10.5 && this.waterSkips < (this.shotBall?.waterSkips ?? 3) && this.ballVel.y < 0) {
          // Exciting Pirate Cannonball water skip!
          this.waterSkips++;
          this.ballPos.y = this.field.waterLevel + 0.18;
          this.ballVel.y = Math.abs(this.ballVel.y) * 0.56 + 2.8;
          this.ballVel.x *= 0.86;
          this.ballVel.z *= 0.86;
          this.ctx.audio.waterSkip();
          this.fx.waterPlume(this.ballPos.clone());
          this.shotBonusPoints += 75;
          this.hud.showCallout(`VATTENSTUDS ×${this.waterSkips}! 🌊`, `WATER SKIP ×${this.waterSkips}! 🌊`);
        } else {
          // Water hazard splash + clean drop
          this.fx.waterPlume(this.ballPos.clone());
          this.ctx.audio.surfaceLand("water", 0.9);
          // The penalty is not taken here: the Shot Options card opens and the player chooses
          // (a free drop, a mulligan, or the standard drop with its penalty).
          this.shotHazard = "water";
          this.hud.showCallout("Vattenhinder! Välj i Slagval 🌊", "Water hazard! Choose in Shot Options 🌊");
          this.shotDropped = true;
          // Drop safely back on nearest fairway centerline before water (falling back to safeDropPos if centerline is water)
          const cl = this.field.closestOnCenterline(this.safeDropPos.x, this.safeDropPos.z);
          const clSurf = this.field.sampleSurface(cl.alongX, cl.alongZ);
          const dropX = clSurf === "water" ? this.safeDropPos.x : cl.alongX;
          const dropZ = clSurf === "water" ? this.safeDropPos.z : cl.alongZ;
          const dropY = this.field.sampleHeight(dropX, dropZ) + 0.16;
          this.ballPos.set(dropX, dropY, dropZ);
          this.ballVel.set(0, 0, 0);
          this.finishShot();
          return;
        }
      }

      // Terrain heightfield collision & sloped bounce/roll
      const groundY = this.field.sampleHeight(this.ballPos.x, this.ballPos.z) + 0.15;
      const above = this.ballPos.y - groundY;
      const n = above <= 0.04 ? this.field.sampleNormal(this.ballPos.x, this.ballPos.z, this.tmpNormal) : null;
      // (a ball within a few centimetres of the turf and not on its way up is running along it)
      if (n && touchesGround(above, this.ballVel, n)) {
        this.ballPos.y = groundY;

        if (!this.shotCarryRecorded && this.flightTime > 0.12) {
          if (!this.putting && this.ballVel.y < -3) this.burst(surf === "bunker" ? "sand" : "turf");
          this.shotCarryRecorded = true;
          this.shotCarryM = Math.hypot(this.ballPos.x - this.shotStartPos.x, this.ballPos.z - this.shotStartPos.z);
          // landing angle from the velocity just before the turf takes the ball
          this.shotDescentDeg = (Math.atan2(Math.max(0, -this.ballVel.y), Math.max(0.5, Math.hypot(this.ballVel.x, this.ballVel.z))) * 180) / Math.PI;
          const dx = this.ballPos.x - this.shotStartPos.x;
          const dz = this.ballPos.z - this.shotStartPos.z;
          // Lateral offset perpendicular to aimHeading (positive = right, negative = left)
          this.shotOfflineM = dx * Math.cos(this.aimHeading) + dz * Math.sin(this.aimHeading);
          // First touchdown after a real flight: surface-specific landing thud (not for putts rolling along the turf)
          const downSpeed = -this.ballVel.y;
          if (!this.putting || downSpeed > 1.5) {
            const landKind =
              surf === "bunker" ? "bunker" :
              surf === "rough" || surf === "semi" ? "rough" :
              surf === "green" || surf === "fringe" ? "green" :
              "fairway";
            this.ctx.audio.surfaceLand(landKind, Math.min(1.25, Math.max(0.3, downSpeed / 14)));
          }
        }
        contactTurf(this.ballVel, this.ballSpin, n, surf, gravity, h);
        if (this.shotBall?.sticky && !this.shotStuck) {
          // a Sticky ball stops where it lands
          this.shotStuck = true;
          this.ballVel.multiplyScalar(0.06);
          this.ballSpin.x = 0;
          this.ballSpin.y = 0;
          this.ballSpin.z = 0;
        }
      }

      // Check cup / gimme capture
      const [pinX, pinZ] = this.field.pinPos;
      const distToPin = Math.hypot(this.ballPos.x - pinX, this.ballPos.z - pinZ);
      const speed = this.ballVel.length();
      const captureR = Math.max(this.kidsRules() ? 0.95 : 0.48, this.shotAssist.captureRadiusM);
      if (distToPin <= captureR && this.ballPos.y <= this.field.sampleHeight(pinX, pinZ) + 1.4 && speed < (this.kidsRules() ? 14 : 6.5)) {
        this.ballPos.set(pinX, this.field.sampleHeight(pinX, pinZ) + 0.08, pinZ);
        this.ballVel.set(0, 0, 0);
        {
          const holedLie = this.getActiveLie();
          this.roundStats.record({
            player: this.session.activePlayerIndex,
            hole: this.field.hole.holeNumber,
            par: this.field.hole.par,
            stroke: holedLie.strokes,
            startSurface: this.shotStartSurface,
            endSurface: "green",
            totalM: Math.hypot(this.ballPos.x - this.shotStartPos.x, this.ballPos.z - this.shotStartPos.z),
            distToPinAfterM: 0,
          });
          this.mulligan = null;
          this.shotOptions = null;
        }
        this.handleHoled();
        this.renderRoundStats();
        return;
      }

      // Out-of-bounds clamp
      const b = this.field.bounds;
      if (
        this.ballPos.x < b.minX + 4 ||
        this.ballPos.x > b.maxX - 4 ||
        this.ballPos.z < b.minZ + 4 ||
        this.ballPos.z > b.maxZ - 4 ||
        // a ball on its way to the flag under the magnet is not lost, however long it takes
        // (a drive flies seven seconds and runs six more; under weak gravity everything takes longer)
        this.flightTime > (this.shotAssist.magnet > 0 ? 40 : 24) / Math.min(1, gravity / BASE_GRAVITY)
      ) {
        if (this.shotAssist.kidsRules) {
          this.rescueJunior();
          return;
        }
        this.ballPos.copy(this.safeDropPos);
        this.ballVel.set(0, 0, 0);
        this.shotHazard = "ob";
        this.hud.showCallout("Utanför banan! Välj i Slagval", "Out of bounds! Choose in Shot Options");
        this.shotDropped = true;
        this.finishShot();
        return;
      }
    }

    this.ballMesh.position.copy(this.ballPos);
    if (this.trailPts.length < 180) {
      const last = this.trailPts[this.trailPts.length - 1];
      if (!last || this.ballPos.distanceToSquared(last) > 0.25) {
        this.trailPts.push(this.ballPos.clone());
        // (a putt draws a thread of its own on the green, in every frame: see PuttingGrid.threadTo)
        if (!this.shotPutt) this.tracer.updatePoints(this.trailPts, 0.085, 0.23);
      }
    }

    // Check if ball has come to rest
    if (this.ballVel.length() < 0.45 && this.flightTime > 0.45) {
      this.settleTimer += dt;
      if (this.settleTimer > 0.55) {
        if (this.shotAssist.kidsRules && this.field.sampleSurface(this.ballPos.x,this.ballPos.z)==="water") {
          this.rescueJunior();
          return;
        }
        this.finishShot();
      }
    } else {
      this.settleTimer = 0;
    }
  }

  private checkFeatureCollisions(dt: number): void {
    if (!this.builtFoliage) return;
    for (const f of this.builtFoliage.features) {
      if (f.hitCooldown > 0) {
        f.hitCooldown -= dt;
        continue;
      }
      const dx = this.ballPos.x - f.worldPos.x;
      const dz = this.ballPos.z - f.worldPos.z;
      const horizD = Math.hypot(dx, dz);
      const hitR = f.spec.kind === "wacky-robot" ? f.radius * (this.kidsRules() ? 1.55 : 1.2) + 0.75 : f.radius + 0.65;
      if (horizD > hitR) continue;

      const kind = f.spec.kind;
      const dy = this.ballPos.y - f.worldPos.y;

      if (kind === "mushroom" && dy < 3.6) {
        f.hitCooldown = 0.6;
        // Trampoline bounce toward the green!
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(18, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.18);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, 12.5, ((pz - this.ballPos.z) / toPinLen) * spd);
        this.ctx.audio.mushroomBoing();
        this.fx.magicSparkles(f.worldPos.clone().add(new THREE.Vector3(0, 2.2, 0)));
        this.shotBonusPoints += 120;
        this.hud.showCallout("SVAMPSTUDS! 🍄 +120", "MUSHROOM BOUNCE! 🍄 +120");
      } else if (kind === "garden-ladybug" && dy < 3.4) {
        // off the ladybird's back, toward the flag
        f.hitCooldown = 0.6;
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(13, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.08);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, Math.max(5, this.ballVel.y), ((pz - this.ballPos.z) / toPinLen) * spd);
        this.ctx.audio.gummyBounce();
        this.fx.magicSparkles(this.ballPos.clone(), 0xef4444);
        this.shotBonusPoints += 100;
        this.hud.showCallout("NYCKELPIGESTUDS! 🐞 +100", "LADYBIRD BOUNCE! 🐞 +100");
      } else if (kind === "garden-snail" && dy < 4.2) {
        // the shell is a springboard: high, and on toward the flag
        f.hitCooldown = 0.7;
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(16, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.12);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, 12, ((pz - this.ballPos.z) / toPinLen) * spd);
        this.ctx.audio.mushroomBoing();
        this.fx.magicSparkles(f.worldPos.clone().add(new THREE.Vector3(0, 2.2, 0)), 0xfbbf24);
        this.shotBonusPoints += 120;
        this.hud.showCallout("SNIGELHOPP! 🐌 +120", "SNAIL SPRING! 🐌 +120");
      } else if (kind === "garden-sprinkler" && dy < 6.0) {
        // caught by the jet: carried on, faster
        f.hitCooldown = 0.9;
        this.ballVel.x *= 1.36;
        this.ballVel.z *= 1.36;
        this.ballVel.y = Math.max(this.ballVel.y + 4.5, 7.5);
        this.ctx.audio.rainbowBoost();
        this.fx.magicSparkles(this.ballPos.clone(), 0x7dd3fc);
        this.shotBonusPoints += 120;
        this.hud.showCallout("VATTENSKJUTS! 💦 +120", "SPRINKLER BOOST! 💦 +120");
      } else if ((kind === "rainbow" || kind === "candy-ramp") && dy < 5.0) {
        f.hitCooldown = 0.9;
        this.ballVel.x *= 1.38;
        this.ballVel.z *= 1.38;
        this.ballVel.y = Math.max(this.ballVel.y + 4.5, 7.5);
        this.ctx.audio.rainbowBoost();
        this.fx.magicSparkles(this.ballPos.clone());
        this.shotBonusPoints += 120;
        this.hud.showCallout(
          kind === "rainbow" ? "REGNBÅGSBOOST! 🌈 +120" : "POLKAGRISBOOST! 🍬 +120",
          kind === "rainbow" ? "RAINBOW BOOST! 🌈 +120" : "PEPPERMINT BOOST! 🍬 +120",
        );
      } else if (kind === "warp-ring" && dy > 0.5 && dy < f.radius * 2.4) {
        f.hitCooldown = 1.0;
        this.ballVel.x *= 1.42;
        this.ballVel.z *= 1.42;
        this.ballVel.y += 2.6;
        this.ctx.audio.warpRingChime(1);
        this.fx.magicSparkles(this.ballPos.clone(), 0x38bdf8);
        this.shotBonusPoints += 180;
        this.hud.showCallout("WARP-RING BOOST! 🚀 +180", "WARP RING BOOST! 🚀 +180");
      } else if ((kind === "asteroid" || kind === "gummy-bumper") && dy < 4.5) {
        f.hitCooldown = 0.55;
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(12, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.05);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, Math.max(4, this.ballVel.y), ((pz - this.ballPos.z) / toPinLen) * spd);
        this.ctx.audio.gummyBounce();
        this.fx.magicSparkles(this.ballPos.clone());
        this.shotBonusPoints += 90;
      } else if (kind === "barrel" && dy < 3.0) {
        f.hitCooldown = 2.0;
        f.group.visible = false;
        this.ctx.audio.barrelChainBoom(0);
        this.fx.cannonExplosion(f.worldPos.clone().add(new THREE.Vector3(0, 1.2, 0)));
        this.shake.kick(0.45);
        this.shotBonusPoints += 150;
        this.hud.showCallout("KRUTTUNNA SPRÄNGD! 💥 +150", "RUM BARREL BOOM! 💥 +150");
      } else if (kind === "pinata" && dy > 0.8 && dy < 7.0) {
        f.hitCooldown = 2.5;
        this.ctx.audio.pinataPop();
        this.ctx.audio.candyRain();
        this.fx.confettiBurst(f.worldPos.clone().add(new THREE.Vector3(0, 3.6, 0)), 52, 1.25);
        this.shotBonusPoints += 220;
        this.hud.showCallout("PIÑATA-KONFETTI! 🎉 +220", "PIÑATA CONFETTI! 🎉 +220");
      } else if (kind === "dino-egg" && dy < 3.0) {
        f.hitCooldown = 2.0;
        this.ctx.audio.dinoEggCrack();
        this.fx.confettiBurst(f.worldPos.clone().add(new THREE.Vector3(0, 1.2, 0)), 34, 0.9);
        this.shotBonusPoints += 180;
        this.hud.showCallout("DINO-ÄGG KLÄCKT! 🥚 +180", "DINO EGG HATCHED! 🥚 +180");
      } else if ((kind === "dino-grazer" || kind === "dino-tall") && dy < (kind === "dino-tall" ? 11.0 : 4.2)) {
        f.hitCooldown = 2.0;
        if (kind === "dino-tall") this.ctx.audio.trexRoar();
        else this.ctx.audio.dinoHappyCall();
        this.fx.magicSparkles(this.ballPos.clone());
        this.shotBonusPoints += 180;
        this.hud.showCallout(
          kind === "dino-tall" ? "HÖJD-BONUS BRACHIOSAURUS! 🦕 +180" : "GLAD TRICERATOPS! 🦖 +180",
          kind === "dino-tall" ? "LOFT BONUS BRACHIOSAURUS! 🦕 +180" : "HAPPY TRICERATOPS! 🦖 +180",
        );
      } else if (kind === "treasure" && dy < 3.0) {
        f.hitCooldown = 2.5;
        this.ctx.audio.treasureOpen();
        this.fx.goldCoinFountain(f.worldPos.clone().add(new THREE.Vector3(0, 1.2, 0)));
        this.shotBonusPoints += 200;
        this.hud.showCallout("SKATTKISTA ÖPPNAD! 💎 +200", "TREASURE CHEST OPENED! 💎 +200");
      } else if (kind === "ufo" && dy > 2.5 && dy < 13.0) {
        f.hitCooldown = 2.5;
        this.ctx.audio.ufoBeam();
        this.fx.magicSparkles(this.ballPos.clone(), 0x34d399);
        this.shotBonusPoints += 250;
        this.hud.showCallout("UFO-TRÄFF! 🛸 +250", "UFO BONUS! 🛸 +250");
      } else if (kind === "slime-pad" && dy < 3.4) {
        f.hitCooldown = 0.6;
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(19, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.24);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, 13.5, ((pz - this.ballPos.z) / toPinLen) * spd);
        this.ctx.audio.mushroomBoing();
        this.fx.magicSparkles(f.worldPos.clone().add(new THREE.Vector3(0, 1.8, 0)), 0x4ade80);
        this.shotBonusPoints += 140;
        this.hud.showCallout("SLEMSTUDS! 🟩 +140", "SLIME BOUNCE! 🟩 +140");
      } else if (kind === "tnt-block" && dy < 3.2) {
        f.hitCooldown = 2.0;
        f.group.visible = false;
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(18, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.22);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, Math.max(9.5, this.ballVel.y + 6.0), ((pz - this.ballPos.z) / toPinLen) * spd);
        this.ctx.audio.barrelChainBoom(0);
        this.fx.cannonExplosion(f.worldPos.clone().add(new THREE.Vector3(0, 1.2, 0)));
        this.shake.kick(0.5);
        this.shotBonusPoints += 200;
        this.hud.showCallout("KRUTSMÄLL! 🧨 +200", "POWDER BOOST! 🧨 +200");
      } else if (kind === "crystal-boost" && dy < 3.0) {
        f.hitCooldown = 0.85;
        this.ballVel.x *= 1.42;
        this.ballVel.z *= 1.42;
        this.ballVel.y = Math.max(this.ballVel.y + 3.5, 6.0);
        this.ctx.audio.rainbowBoost();
        this.fx.magicSparkles(this.ballPos.clone(), 0xef4444);
        this.shotBonusPoints += 140;
        this.hud.showCallout("KRISTALLTURBO! ⚡ +140", "CRYSTAL TURBO! ⚡ +140");
      } else if (kind === "voxel-mob" && dy < 3.5) {
        f.hitCooldown = 2.0;
        this.ctx.audio.pinataPop();
        this.fx.confettiBurst(f.worldPos.clone().add(new THREE.Vector3(0, 1.8, 0)), 36, 1.0);
        this.shotBonusPoints += 180;
        this.hud.showCallout("BLOCK-BONUS! 🧱 +180", "VOXEL MOB BONUS! 🧱 +180");
      } else if (kind === "sunflower" && dy < 3.6) {
        f.hitCooldown = 1.8;
        this.ctx.audio.treasureOpen();
        this.fx.goldCoinFountain(f.worldPos.clone().add(new THREE.Vector3(0, 2.0, 0)));
        this.shotBonusPoints += 180;
        this.hud.showCallout("SOLROS-SOLPOÄNG! 🌻 +180", "SUNFLOWER SUN BONUS! 🌻 +180");
      } else if (kind === "watering-can" && dy < 3.6) {
        f.hitCooldown = 1.0;
        this.ballVel.x *= 1.34;
        this.ballVel.z *= 1.34;
        this.ballVel.y = Math.max(this.ballVel.y + 4.0, 7.2);
        this.ctx.audio.rainbowBoost();
        this.fx.magicSparkles(this.ballPos.clone(), 0x4ade80);
        this.shotBonusPoints += 150;
        this.hud.showCallout("VATTENKANNEBOOST! 💦 +150", "WATERING CAN BOOST! 💦 +150");
      } else if (kind === "hedgehog" && dy < 3.4) {
        f.hitCooldown = 0.55;
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(13, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.08);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, Math.max(4.5, this.ballVel.y), ((pz - this.ballPos.z) / toPinLen) * spd);
        this.ctx.audio.gummyBounce();
        this.fx.magicSparkles(this.ballPos.clone(), 0xd97706);
        this.shotBonusPoints += 100;
        this.hud.showCallout("IGELKOTTSSTUDS! 🦔 +100", "HEDGEHOG BOUNCE! 🦔 +100");
      } else if (kind === "sleepy-zombie" && dy < 4.0) {
        f.hitCooldown = 2.0;
        f.group.visible = false;
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(16, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.16);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, Math.max(6.5, this.ballVel.y + 3.5), ((pz - this.ballPos.z) / toPinLen) * spd);
        this.ctx.audio.pinataPop();
        this.fx.confettiBurst(f.worldPos.clone().add(new THREE.Vector3(0, 1.8, 0)), 44, 1.1);
        this.shake.kick(0.35);
        this.shotBonusPoints += 220;
        this.hud.showCallout("ZOMBIE BORTKNUFFAD! 🧟 +220", "ZOMBIE KNOCKED OUT! 🧟 +220");
      } else if (kind === "horse-jump" && dy < 4.5) {
        f.hitCooldown = 0.85;
        this.ballVel.x *= 1.36;
        this.ballVel.z *= 1.36;
        this.ballVel.y = Math.max(this.ballVel.y + 4.8, 8.2);
        this.ctx.audio.rainbowBoost();
        this.fx.magicSparkles(this.ballPos.clone(), 0xfbbf24);
        this.shotBonusPoints += 150;
        this.hud.showCallout("HOPPHINDER-GALOPP! 🐴 +150", "SHOW JUMP GALLOP! 🐴 +150");
      } else if (kind === "golden-apple" && dy < 3.4) {
        f.hitCooldown = 2.0;
        this.ctx.audio.treasureOpen();
        this.fx.goldCoinFountain(f.worldPos.clone().add(new THREE.Vector3(0, 1.6, 0)));
        this.shotBonusPoints += 200;
        this.hud.showCallout("GULDÄPPLE! 🍎 +200", "GOLDEN APPLE! 🍎 +200");
      } else if (kind === "horse-friend" && dy < 4.0) {
        f.hitCooldown = 2.0;
        this.ctx.audio.dinoHappyCall();
        this.fx.confettiBurst(f.worldPos.clone().add(new THREE.Vector3(0, 2.2, 0)), 38, 1.0);
        this.shotBonusPoints += 180;
        this.hud.showCallout("GLAD PONNY HEJAR! 🐴💛 +180", "HAPPY PONY CHEERS! 🐴💛 +180");
      } else if (kind === "wacky-robot" && !f.triggered && dy < 4.8) {
        f.triggered = true;
        f.hitCooldown = 999;
        f.group.visible = false;
        const boomPos = f.worldPos.clone().add(new THREE.Vector3(0, 1.35, 0));
        this.fx.robotExplosion(boomPos);
        this.ctx.audio.explode();
        this.ctx.audio.robotImpact("fire");
        this.shake.kick(0.38);
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(15.5, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.08);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, Math.max(6.8, this.ballVel.y + 3.0), ((pz - this.ballPos.z) / toPinLen) * spd);
        this.shotBonusPoints += 150;
        this.hud.showCallout("ROBOT-SMÄLL! 🤖💥 +150", "ROBOT BOOM! 🤖💥 +150");
      } else if (kind === "robot-booster" && dy < 3.4) {
        f.hitCooldown = 0.6;
        const [px, pz] = this.field.pinPos;
        const toPinLen = Math.hypot(px - this.ballPos.x, pz - this.ballPos.z) || 1;
        const spd = Math.max(25, Math.hypot(this.ballVel.x, this.ballVel.z) * 1.42);
        this.ballVel.set(((px - this.ballPos.x) / toPinLen) * spd, Math.max(5.5, this.ballVel.y + 2.5), ((pz - this.ballPos.z) / toPinLen) * spd);
        this.ctx.audio.rainbowBoost();
        this.fx.magicSparkles(this.ballPos.clone(), 0x22d3ee);
        this.shotBonusPoints += 125;
        this.hud.showCallout("TURBOBAND! ⚡ +125", "CONVEYOR BOOST! ⚡ +125");
      } else if (kind === "robot-battery" && !f.triggered && dy < 4.0) {
        f.triggered = true;
        f.group.visible = false;
        this.ctx.audio.gold();
        this.fx.magicSparkles(f.worldPos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0x4ade80);
        this.shotBonusPoints += 100;
        this.hud.showCallout("BATTERI-BONUS! 🔋 +100", "BATTERY BONUS! 🔋 +100");
      }
    }
  }

  private handleHoled(viaGimme = false, pickedUp = false, autoPutt = 0): void {
    this.inFlight = false;
    const lie = this.getActiveLie();
    lie.pos.copy(this.ballPos);
    lie.holed = true;
    this.syncPutting();
    lie.bonusPoints += this.shotBonusPoints;

    const scoreInfo = recordGolfHoleScore(
      this.session,
      Math.max(1, lie.strokes),
      this.field.hole.par,
      lie.bonusPoints,
    );
    // coins for the saved player: a hole played to the end, more for a better score
    if (!pickedUp) this.ctx.reward?.({ seat: this.session.activePlayerIndex, coins: 3 + 2 * Math.max(0, scoreInfo.stars) });

    if (pickedUp) {
      // no fanfare for a ball that was picked up
      this.ctx.audio.ui();
      this.hud.showCallout(`Bollen upplockad: ${lie.strokes} slag`, `Picked up: ${lie.strokes} strokes`);
    } else {
      this.ctx.audio.cupDrop();
      if (!this.putting) this.ctx.audio.flagstickClank();
      this.ctx.audio.golfScoreFanfare(lie.strokes - this.field.hole.par, lie.strokes === 1);
      this.fx.confettiBurst(this.ballPos.clone().add(new THREE.Vector3(0, 1.4, 0)), 56, 1.3);
    }
    // One big banner across the screen says what the player scored (replaces the small call-out,
    // so the two never stack). It holds ~3.6 s and may carry over onto the next hole.
    const kind = pickedUp ? "pickedup" : autoPutt > 0 ? "autoputt" : viaGimme ? "gimme" : "holed";
    this.hud.showHoleOutBanner(
      buildHoleOutBanner(
        this.session,
        this.cfg.holes.map((h) => h.par),
        Math.max(1, lie.strokes),
        this.field.hole.par,
        this.field.hole.holeNumber,
        kind,
        autoPutt,
      ),
    );
    this.hud.sync(this.session);

    // Check if all players have holed out on this hole
    const allHoled = this.playerLies.every((p) => p.holed);
    if (allHoled) {
      const holeIdx = this.session.currentHole;
      this.prevHoleResults.remember(
        buildPrevHoleResults(
          this.session,
          this.cfg.holes.map((h) => h.par),
          holeIdx,
          this.field.hole.holeNumber,
          this.field.hole.par,
          this.playerLies.map((l) => l.strokes),
        ),
      );
      // (skins and hole play: a little longer, for who took the hole)
      this.nextHoleTimer = this.scoreFormatHole() ? 4.6 : 2.8;
      // The hole is over: stay at the green where the ball finished. camTargetPos still holds the
      // view behind the spot the shot was struck from, and with the flight over the camera would
      // otherwise glide all the way back there while the celebration is on.
      this.holdCameraAtFinish();
    } else {
      // Advance to next unfinished player
      advanceToNextPlayer(this.session, this.playerLies);
      this.syncBallToActivePlayer(false);
      this.hud.sync(this.session);
      this.hud.showTurnBanner(this.session);
    }
  }

  /**
   * After the last ball of a hole is in (holed, gimme, auto-putt, stroke cap or picked up): keep the
   * camera where the shot ended, looking at the cup, until the next hole loads.
   */
  private holdCameraAtFinish(): void {
    if (!this.field) return;
    this.camTargetPos.copy(this.camera.position);
    const [px, pz] = this.field.pinPos;
    this.camLookAt.set(px, this.field.sampleHeight(px, pz) + 0.6, pz);
  }

  private finishShot(): void {
    this.inFlight = false;
    if (this.clickLog && this.clickLog.launched) {
      const c = this.clickLog;
      const rest = this.ballPos;
      const trail = this.trailPts.length ? this.trailPts[this.trailPts.length - 1] : null;
      this.logClick("landed", {
        rest: [+rest.x.toFixed(2), +rest.z.toFixed(2)],
        restSurf: this.field.sampleSurface(rest.x, rest.z),
        hazard: this.shotHazard,
        lastTrail: trail ? [+trail.x.toFixed(2), +trail.z.toFixed(2)] : null,
        restMissM: +Math.hypot(rest.x - c.x, rest.z - c.z).toFixed(2),
        trailMissM: trail ? +Math.hypot(trail.x - c.x, trail.z - c.z).toFixed(2) : null,
      });
      this.clickLog = null;
    }
    this.tracerFadeTimer = TRACER_STAYS_S + TRACER_GOES_S;
    const totalM = Math.hypot(this.ballPos.x - this.shotStartPos.x, this.ballPos.z - this.shotStartPos.z);
    const [statPinX, statPinZ] = this.field.pinPos;
    const toPinM = Math.hypot(this.ballPos.x - statPinX, this.ballPos.z - statPinZ);
    // (the figures are final now; a tap of a metre or so leaves no shot to describe)
    if (totalM > 1.5 || this.juniorChange !== undefined) this.hud.showShotTelemetry(this.shotTelemetry(false));
    else this.hud.hideShotTelemetry();
    const lie = this.getActiveLie();
    this.roundStats.record({
      player: this.session.activePlayerIndex,
      hole: this.field.hole.holeNumber,
      par: this.field.hole.par,
      stroke: lie.strokes,
      startSurface: this.shotStartSurface,
      endSurface: this.field.sampleSurface(this.ballPos.x, this.ballPos.z),
      totalM,
      distToPinAfterM: toPinM,
    });
    lie.pos.copy(this.ballPos);
    lie.bonusPoints += this.shotBonusPoints;
    const active = getActivePlayer(this.session);
    active.shotsTaken += 1;
    if (this.shotBonusPoints > 0) active.score += this.shotBonusPoints;
    this.ctx.reward?.({ seat: this.session.activePlayerIndex, hit: this.shotBonusPoints > 0 });

    // Gimme Circle auto-complete (+1 stroke) when ball settles inside configured Gimme ring
    const [gPinX, gPinZ] = this.field.pinPos;
    const settledDistToPin = Math.hypot(this.ballPos.x - gPinX, this.ballPos.z - gPinZ);
    // No putting: a ball that comes to rest on the green (or its fringe) is putted out for the player
    if (this.gimmeDistanceM < 0) {
      const surf = this.field.sampleSurface(this.ballPos.x, this.ballPos.z);
      if (surf === "green" || surf === "fringe") {
        const putts = settledDistToPin <= 2.5 ? 1 : settledDistToPin <= 12 ? 2 : this.kidsRules() ? 2 : 3;
        for (let i = 0; i < putts; i++) this.roundStats.addPutt(this.session.activePlayerIndex);
        this.mulligan = null;
        this.shotOptions = null;
        this.renderRoundStats();
        lie.strokes += putts;
        this.ballPos.set(gPinX, this.field.sampleHeight(gPinX, gPinZ) + 0.08, gPinZ);
        this.ballMesh.position.copy(this.ballPos);
        this.handleHoled(false, false, putts);
        return;
      }
    }
    if (this.gimmeDistanceM > 0.2 && settledDistToPin <= this.gimmeDistanceM) {
      this.roundStats.addPutt(this.session.activePlayerIndex);
      this.mulligan = null;
      this.shotOptions = null;
      this.renderRoundStats();
      lie.strokes += 1;
      this.ballPos.set(gPinX, this.field.sampleHeight(gPinX, gPinZ) + 0.08, gPinZ);
      this.ballMesh.position.copy(this.ballPos);
      this.handleHoled(true);
      return;
    }

    // Max stroke cap (par + 4 in Barn, par + 5 in Vuxen) so nobody ever gets stuck
    const maxStrokes = this.maxStrokes();
    if (lie.strokes >= maxStrokes) {
      this.shotOptions = null;
      this.handleHoled();
      this.renderRoundStats();
      return;
    }

    // the commentator's line on the shot (a drop has had its own call-out)
    if (!this.shotDropped && getCommentaryMode() !== "off") {
      const [cPinX, cPinZ] = this.field.pinPos;
      const line = commentOnShot(
        {
          stroke: lie.strokes,
          par: this.field.hole.par,
          from: this.shotStartSurface,
          to: this.field.sampleSurface(this.ballPos.x, this.ballPos.z),
          totalM,
          toPinBeforeM: Math.hypot(this.shotStartPos.x - cPinX, this.shotStartPos.z - cPinZ),
          toPinM,
        },
        this.field.hole.holeNumber * 7 + lie.strokes * 3 + Math.round(totalM),
      );
      if (line) {
        this.hud.showCommentary(line.sv, line.en);
      }
    }

    // Water / OB: the player who hit chooses in the Shot Options card before the turn moves on
    const hazard = this.shotHazard;
    const holdTurn = hazard !== null && this.shotOptions !== null;
    if (this.shotOptions) {
      this.shotOptions.resultPos.copy(this.ballPos);
      this.shotOptions.hazard = hazard;
      this.shotOptions.pending = hazard !== null;
      this.shotOptions.turnHeld = holdTurn && this.session.players.length > 1;
    }

    // Rotate turn in multiplayer to next unfinished player
    if (this.session.players.length > 1 && !holdTurn) {
      advanceToNextPlayer(this.session, this.playerLies);
      this.hud.showTurnBanner(this.session);
    }

    this.syncBallToActivePlayer(false);
    this.hud.sync(this.session);
    this.renderRoundStats();
    if (hazard && this.shotOptionsAvailable()) this.hud.openShotOptions(hazard);
  }

  /** Round statistics pill (fairways hit, greens in regulation, putts, longest drive) + mulligan. */
  private renderRoundStats(): void {
    const lie = this.playerLies[this.session.activePlayerIndex];
    const canMulligan =
      getRoundSetup().mulligans &&
      this.mulligan !== null &&
      !this.inFlight &&
      !this.session.roundFinished &&
      this.session.players.length === 1 &&
      this.mulligan.hole === this.field.hole.holeNumber &&
      Boolean(lie) &&
      !lie.holed;
    this.hud.setCanMulligan(canMulligan);
    const so = this.shotOptions;
    this.hud.setShotOptions(this.shotOptionsAvailable(), so?.pending ? so.hazard : null);
  }

  /** SLAGVAL shows once a shot has been played on this hole, the ball is at rest and nobody has holed out. */
  private shotOptionsAvailable(): boolean {
    const so = this.shotOptions;
    if (!so || this.inFlight || this.session.roundFinished || !this.field) return false;
    if (so.hole !== this.field.hole.holeNumber) return false;
    const lie = this.playerLies[so.player];
    return Boolean(lie) && !lie.holed && !this.playerLies.every((l) => l.holed);
  }

  /** The standard drop after water (penalty stroke, none on the family rules) or OB (back where it was played). */
  private settlePendingHazard(releaseTurn: boolean): void {
    const so = this.shotOptions;
    if (!so || !so.pending) return;
    so.pending = false;
    const lie = this.playerLies[so.player];
    if (lie && so.hazard === "water" && !this.kidsRules()) lie.strokes += 1;
    this.hud.closeShotOptions();
    if (lie && !lie.holed && lie.strokes >= this.maxStrokes()) {
      so.turnHeld = false;
      this.shotOptions = null;
      this.ballPos.copy(lie.pos);
      this.handleHoled();
      this.renderRoundStats();
      return;
    }
    if (releaseTurn) this.releaseHeldTurn();
    this.hud.sync(this.session);
  }

  private releaseHeldTurn(): void {
    const so = this.shotOptions;
    if (!so || !so.turnHeld) return;
    so.turnHeld = false;
    if (this.session.players.length > 1) {
      advanceToNextPlayer(this.session, this.playerLies);
      this.hud.showTurnBanner(this.session);
    }
  }

  /** Nearest fairway point of the centre line level with (x, z): searched out to both sides along the hole. */
  private fairwayDropSpot(bx: number, bz: number): { x: number; z: number } | null {
    const S = this.field.samples;
    let near = 0;
    let best = Infinity;
    for (let i = 0; i < S.length; i++) {
      const d = (S[i].x - bx) * (S[i].x - bx) + (S[i].z - bz) * (S[i].z - bz);
      if (d < best) {
        best = d;
        near = i;
      }
    }
    for (let d = 0; d < S.length; d++) {
      for (const i of d === 0 ? [near] : [near - d, near + d]) {
        if (i < 0 || i >= S.length) continue;
        if (this.field.sampleSurface(S[i].x, S[i].z) === "fairway") return { x: S[i].x, z: S[i].z };
      }
    }
    return null;
  }

  /** A choice in the Shot Options card. Every choice is counted from the state before the last shot. */
  private applyShotOption(choice: ShotOptionChoice): void {
    const so = this.shotOptions;
    if (!so || !this.shotOptionsAvailable()) {
      this.hud.closeShotOptions();
      return;
    }
    if (choice === "replay-hole" || choice === "next-hole") {
      this.leaveHoleFromShotOptions(choice);
      return;
    }
    if (choice === "continue") {
      this.settlePendingHazard(true);
      this.syncBallToActivePlayer(false);
      this.hud.sync(this.session);
      this.renderRoundStats();
      return;
    }
    const lie = this.playerLies[so.player];
    const player = this.session.players[so.player];
    if (!lie || !player) return;
    so.pending = false;
    so.turnHeld = false;
    // the player who played the shot takes the next one from wherever the choice puts the ball
    this.session.activePlayerIndex = so.player;
    let sv = "";
    let en = "";
    if (choice === "mulligan") {
      lie.pos.copy(so.pos);
      lie.strokes = so.strokes;
      lie.bonusPoints = so.bonus;
      player.shotsTaken = so.shotsTaken;
      player.score = so.score;
      this.roundStats.undoLast();
      this.mulligansTaken++;
      this.hud.setMulliganCount(this.mulligansTaken);
      sv = "Mulligan: slå om utan plikt";
      en = "Mulligan: re-hit, no penalty";
    } else if (choice === "rehit-penalty") {
      lie.pos.copy(so.pos);
      lie.strokes = so.strokes + 2;
      sv = "Slå om: slag och distans, +1 plikt";
      en = "Re-hit: stroke and distance, +1 penalty";
    } else {
      const spot = this.fairwayDropSpot(so.resultPos.x, so.resultPos.z);
      const pen = choice === "drop-penalty" ? 1 : 0;
      lie.strokes = so.strokes + 1 + pen;
      if (spot) {
        lie.pos.set(spot.x, this.field.sampleHeight(spot.x, spot.z) + 0.16, spot.z);
        sv = pen ? "Dropp på fairway: +1 plikt" : "Dropp på fairway: ingen plikt";
        en = pen ? "Drop on fairway: +1 penalty" : "Drop on fairway: no penalty";
      } else {
        const tee = this.teeSpotFor(so.player);
        lie.pos.set(tee.x, this.field.sampleHeight(tee.x, tee.z) + 0.16, tee.z);
        sv = pen ? "Dropp på tee: +1 plikt" : "Dropp på tee: ingen plikt";
        en = pen ? "Drop on the tee: +1 penalty" : "Drop on the tee: no penalty";
      }
    }
    this.mulligan = null;
    this.shotOptions = null;
    this.hud.setShotOptions(false);
    this.hqTracer.reset();
    this.tracer.clear();
    this.hud.hideShotTelemetry();
    this.syncBallToActivePlayer(true);
    if (choice === "mulligan" || choice === "rehit-penalty") {
      this.aimHeading = so.aimHeading;
      this.freeCam.ref = this.aimHeading;
      this.syncAimChevrons();
      this.updateAimLine();
    }
    this.hud.sync(this.session);
    this.renderRoundStats();
    this.hud.showCallout(sv, en);
    // a penalty that reaches the stroke cap finishes the hole, as it would after a played shot
    if (!lie.holed && lie.strokes >= this.maxStrokes()) {
      this.handleHoled();
      this.renderRoundStats();
    }
  }

  /**
   * Shot Options → "Spela om hålet" / "Nästa hål": the current hole is left as it stands (an unfinished
   * hole keeps no score, a pending water / OB drop is dropped without its penalty) and the hole is
   * loaded again from the tee, or the next hole is loaded the same way the menu's hole arrows do.
   */
  private leaveHoleFromShotOptions(choice: "replay-hole" | "next-hole"): void {
    const cur = this.session.currentHole;
    if (choice === "next-hole" && cur + 1 >= this.session.totalHoles) {
      this.hud.closeShotOptions();
      return;
    }
    this.hud.closeShotOptions();
    this.shotOptions = null;
    this.shotHazard = null;
    this.rescue = null;
    this.touchdown = 0;
    this.hud.setShotOptions(false);
    this.mulligan = null;
    this.nextHoleTimer = 0;
    this.hud.hideShotTelemetry();
    this.loadHole(choice === "replay-hole" ? cur : cur + 1);
    this.hud.showTurnBanner(this.session);
    this.renderRoundStats();
    if (choice === "replay-hole") this.hud.showCallout("Hålet spelas om från tee", "Replaying the hole from the tee");
  }

  /** Names and colours from Round Settings onto the players of this round. */
  private canEditPlayers(count: number): boolean {
    if (this.inFlight || this.nextHoleTimer > 0 || this.session.roundFinished || this.shotOptions?.pending ||
        (count < this.playerLies.length && this.playerLies.slice(0, count).every(lie => lie.holed))) {
      this.hud.showCallout("Byt spelare inför nästa slag", "Change players before the next shot");
      return false;
    }
    return true;
  }

  private resizeRound(count: number): void {
    if (!this.canEditPlayers(count)) return;
    setPartyCount(count);
    setGolfLaunchOptions({playerCount: count});
    const previous = this.session.activePlayerIndex;
    for (let i=count; i<this.playerLies.length; i++) this.parkedLies.set(i, this.playerLies[i]);
    setFantasyPlayerCount(this.session, count);
    this.applyRoster();
    this.playerLies = this.session.players.map((_, i) =>
      this.playerLies[i] ?? this.parkedLies.get(i) ?? {
        pos: this.teeSpotFor(i), strokes: 0, holed: false, bonusPoints: 0,
      });
    // A changed assistance level may move a tee, never a ball already played.
    this.playerLies.forEach((lie, i) => {
      if (!lie.strokes && !lie.holed) lie.pos.copy(this.teeSpotFor(i));
    });
    if (this.formatOf === this.session && this.formatState) {
      const state = this.formatState;
      resizeFormatState(state, getRoundSetup().format, count, this.parkedWins);
      this.session.holesWon = state.format === "stroke" ? undefined : state.won;
    }
    if (this.getActiveLie().holed) this.session.activePlayerIndex = this.playerLies.findIndex(lie => !lie.holed);
    if (previous !== this.session.activePlayerIndex || (this.shotOptions && this.shotOptions.player >= count)) {
      this.shotOptions = null;
      this.mulligan = null;
      this.hud.closeShotOptions();
      this.hud.setShotOptions(false);
    }
    this.placeForwardMarkers();
    if (previous !== this.session.activePlayerIndex || !this.getActiveLie().strokes) this.syncBallToActivePlayer(true);
    else this.updateTelemetry();
    this.hud.sync(this.session);
    this.hud.showTurnBanner(this.session);
    this.renderRoundStats();
  }

  private applyRoster(): void {
    const roster = getRoundSetup().players;
    const indexes = this.ctx.strokeIndexes?.(this.id) ?? [];
    this.session.indexes = indexes;
    this.session.players.forEach((p, i) => {
      p.name = playerName(i) ?? p.name;
      p.hcp = roster[i]?.hcp ?? 0;
      p.received = indexes.map(index => handicapStrokes(p.hcp ?? 0, index));
      if (roster[i]) p.color = roster[i].color;
    });
  }

  /** The family rules of the old Barn mode apply from forgiveness level 3 (Familj / Barn) upwards. */
  private kidsRules(): boolean {
    return assistProfile(playerAssistLevel(this.session?.activePlayerIndex ?? 0)).kidsRules;
  }

  /** Stroke cap on a hole (par + 4 with the family rules, par + 5 without), so nobody ever gets stuck. */
  private maxStrokes(): number {
    return this.field.hole.par + strokeCapOverPar(this.kidsRules());
  }

  // ---------------------------------------------------------------------------
  // Zoom & scouting camera: "+" brings up a telephoto camera and zooms in, "-" zooms out
  // and puts it away again at 1x (zoomCamera.ts).
  // ---------------------------------------------------------------------------

  private readonly onZoomDragMove = (e: PointerEvent): void => {
    const d = this.zoomDrag;
    if (!d) return;
    if (!this.zoomCam.engaged) {
      this.endZoomDrag();
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.down.clientX, e.clientY - d.down.clientY) < 5) return;
    d.moved = true;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    this.zoomCam.panDrag(dx, dy);
  };

  private readonly onZoomDragEnd = (): void => {
    const d = this.zoomDrag;
    this.endZoomDrag();
    // a press that looked around never changes the shot aim; a plain click aims, as usual
    if (d && !d.moved && this.zoomCam.engaged) this.aimAtPointer(d.down);
  };

  private readonly onZoomDragCancel = (): void => {
    this.endZoomDrag();
  };

  private endZoomDrag(): void {
    this.zoomDrag = null;
    window.removeEventListener("pointermove", this.onZoomDragMove);
    window.removeEventListener("pointerup", this.onZoomDragEnd);
    window.removeEventListener("pointercancel", this.onZoomDragCancel);
    this.setZoomCursor(this.zoomCam.engaged ? "grab" : null);
  }

  /** grab / grabbing while the explorer camera is up; the ordinary cursor otherwise. */
  private setZoomCursor(cursor: "grab" | "grabbing" | null): void {
    const el = this.ctx.renderer?.domElement;
    if (!el) return;
    if (cursor) {
      if (this.zoomCursorSaved === null) this.zoomCursorSaved = el.style.cursor;
      if (el.style.cursor !== cursor) el.style.cursor = cursor;
    } else if (this.zoomCursorSaved !== null) {
      el.style.cursor = this.zoomCursorSaved;
      this.zoomCursorSaved = null;
    }
  }

  private static lookKeyAxis(e: KeyboardEvent): { yaw: number; pitch: number } | null {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === "ArrowLeft" || k === "a") return { yaw: -1, pitch: 0 };
    if (k === "ArrowRight" || k === "d") return { yaw: 1, pitch: 0 };
    if (k === "ArrowUp" || k === "w") return { yaw: 0, pitch: 1 };
    if (k === "ArrowDown" || k === "s") return { yaw: 0, pitch: -1 };
    return null;
  }

  private syncZoomLookHold(): void {
    let yaw = 0;
    let pitch = 0;
    for (const k of this.zoomLookKeys) {
      if (k === "left") yaw -= 1;
      else if (k === "right") yaw += 1;
      else if (k === "up") pitch += 1;
      else if (k === "down") pitch -= 1;
    }
    this.zoomCam.setLookHold(Math.sign(yaw), Math.sign(pitch));
  }

  private readonly onZoomKeyUp = (e: KeyboardEvent): void => {
    const ax = FantasyCourseMode.lookKeyAxis(e);
    if (!ax) return;
    const name = ax.yaw < 0 ? "left" : ax.yaw > 0 ? "right" : ax.pitch > 0 ? "up" : "down";
    if (this.zoomLookKeys.delete(name)) this.syncZoomLookHold();
  };

  /** Window lost focus / tab hidden / camera put away: never leave a look key stuck. */
  private readonly onZoomLookRelease = (): void => {
    if (this.zoomLookKeys.size === 0) return;
    this.zoomLookKeys.clear();
    this.syncZoomLookHold();
  };

  private recenterZoomLook(): void {
    this.zoomCam.recenterLook();
    this.syncZoomHud();
  }

  private zoomBlocked(): boolean {
    if (!this.field || this.inFlight || this.flyover || this.session.roundFinished) return true;
    if (typeof document === "undefined") return false;
    if (document.querySelector(".fg-menu-panel.open, .fg-hole-panel.open, .fg-shotopt.open, .sw-confirm")) return true;
    return false;
  }

  private readonly onZoomKeyDown = (e: KeyboardEvent): void => {
    if (this.zoomCam.engaged && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const el0 = e.target as HTMLElement | null;
      const typing = !!el0 && (el0.tagName === "INPUT" || el0.tagName === "TEXTAREA" || el0.tagName === "SELECT" || el0.isContentEditable);
      if (!typing && !this.zoomBlocked()) {
        const ax = FantasyCourseMode.lookKeyAxis(e);
        if (ax) {
          // arrows / WASD look around; they never nudge the shot aim while the camera is up
          e.preventDefault();
          e.stopPropagation();
          const name = ax.yaw < 0 ? "left" : ax.yaw > 0 ? "right" : ax.pitch > 0 ? "up" : "down";
          this.zoomLookKeys.add(name);
          this.syncZoomLookHold();
          return;
        }
        if (e.key === "c" || e.key === "C") {
          // C re-centres the look (instead of opening the scorecard) while the camera is up
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) this.recenterZoomLook();
          return;
        }
      }
    }
    const kind = zoomKeyKind(e);
    if (!kind) return;
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
    if (kind === "escape") {
      // (Esc puts the zoom camera away first; menus and cards keep their own Esc otherwise)
      if (!this.zoomCam.engaged) return;
      e.preventDefault();
      e.stopPropagation();
      this.closeZoomCamera();
      return;
    }
    if (kind === "out" && !this.zoomCam.engaged) return;
    if (this.zoomBlocked()) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat && kind === "in" && this.zoomCam.step === 0) return;
    this.zoomStep(kind === "in" ? 1 : -1);
  };

  private readonly onZoomWheel = (e: WheelEvent): void => {
    if (!this.zoomCam.engaged || this.zoomBlocked()) return;
    const t = e.target as HTMLElement | null;
    if (t && t.closest?.(".fg-menu-panel, .sw-zoom-cam")) return;
    e.preventDefault();
    e.stopPropagation();
    this.zoomWheelAcc += e.deltaY;
    if (Math.abs(this.zoomWheelAcc) < 40) return;
    const dir = this.zoomWheelAcc < 0 ? 1 : -1;
    this.zoomWheelAcc = 0;
    this.zoomStep(dir);
  };

  private zoomStep(dir: 1 | -1): void {
    if (dir > 0) {
      if (this.zoomBlocked()) return;
      this.zoomCam.zoomIn();
    } else {
      this.zoomCam.zoomOut();
    }
    this.syncZoomHud();
  }

  private closeZoomCamera(): void {
    this.onZoomLookRelease();
    if (this.zoomCam.reset()) this.syncZoomHud();
    this.setZoomCursor(null);
  }

  private syncZoomHud(): void {
    if (!this.zoomHud) return;
    const on = this.zoomCam.engaged;
    let dist: number | null = null;
    if (on && this.field) {
      const t = this.zoomTarget();
      dist = Math.hypot(t.x - this.ballPos.x, t.z - this.ballPos.z);
    }
    this.zoomHud.update(on, Math.max(1, this.zoomCam.step), dist, on && this.zoomCam.lookOffCenter);
    this.setZoomCursor(on ? (this.zoomDrag ? "grabbing" : "grab") : null);
  }

  /** What the scout looks at: the clicked aim point, else the flag. */
  private zoomTarget(): { x: number; z: number } {
    if (this.aimTarget) return { x: this.aimTarget.x, z: this.aimTarget.z };
    const [x, z] = this.field.pinPos;
    return { x, z };
  }

  /** Put the ordinary view's pose back before it is eased, so the zoom never feeds into it. */
  private restoreZoomBase(): void {
    if (!this.zoomApplied) return;
    this.zoomApplied = false;
    this.camera.position.copy(this.zoomBasePos);
    this.camCurrentLook.copy(this.zoomBaseLook);
    if (this.camera.fov !== this.zoomBaseFov) {
      this.camera.fov = this.zoomBaseFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** After the ordinary view is eased: narrow the lens and glide forward and up toward the target. */
  private applyZoomCamera(dt: number): void {
    const z = this.zoomCam.update(dt);
    if (!this.zoomCam.active) return;
    if (this.inFlight || this.flyover) {
      this.zoomCam.snap();
      this.syncZoomHud();
      return;
    }
    this.zoomBasePos.copy(this.camera.position);
    this.zoomBaseLook.copy(this.camCurrentLook);
    this.zoomBaseFov = this.camera.fov;
    this.zoomApplied = true;
    if (this.zoomCam.engaged) this.syncZoomHud();

    const target = this.zoomTarget();
    const dx = target.x - this.zoomBasePos.x;
    const dz = target.z - this.zoomBasePos.z;
    const dist = Math.hypot(dx, dz);
    const fwd = scoutForwardM(z, dist, this.putting);
    const rise = scoutRiseM(z, this.putting);
    if (dist > 1e-3 && fwd > 0) {
      const nx = this.zoomBasePos.x + (dx / dist) * fwd;
      const nz = this.zoomBasePos.z + (dz / dist) * fwd;
      const ground = Math.max(this.field.waterLevel, this.field.sampleHeight(nx, nz)) + 1.6;
      this.camera.position.set(nx, Math.max(this.zoomBasePos.y + rise, ground), nz);
    } else {
      this.camera.position.y = this.zoomBasePos.y + rise;
    }
    // the lens tilts up a touch as it rises, so the target stays where it was in the picture
    this.camCurrentLook.y += rise * 0.55;
    // explorer free-look: turn the look round the eye (the horizon stays level); the same
    // position, look point and lens go to Unreal HQ through hqFrame()
    if (this.zoomCam.yaw !== 0 || this.zoomCam.pitch !== 0) {
      const p = this.camera.position;
      const l = rotateLook(p, this.camCurrentLook, this.zoomCam.yaw, this.zoomCam.pitch);
      this.camCurrentLook.set(l.x, l.y, l.z);
      this.camera.up.set(0, 1, 0);
    }
    if (this.zoomCam.engaged && this.zoomHud) this.syncZoomHud();
    const fov = zoomFovDeg(this.zoomBaseFov, z);
    if (Math.abs(this.camera.fov - fov) > 1e-4) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.camCurrentLook);
  }

  // Hole flyover from tee to green: O, or the button in the toolbar / menu
  // ---------------------------------------------------------------------------

  private toggleFlyover(): void {
    if (this.flyover) this.skipFlyoverBack();
    else this.startFlyover();
  }

  /** O, Esc or a click during the flyover: glide back to the view it started from. */
  private skipFlyoverBack(): void {
    if (this.flyover) skipFlyover(this.flyover);
  }

  private startFlyover(): void {
    this.finishBlockView();
    if (this.inFlight || !this.field || this.session.roundFinished) return;
    this.fadeRelease = 0;
    this.closeZoomCamera();
    // the view as it is on screen now: the flyover leaves from here and comes back exactly here
    const c = this.camera.position;
    const l = this.camCurrentLook;
    const plan = buildFlyover(
      { px: c.x, py: c.y, pz: c.z, lx: l.x, ly: l.y, lz: l.z, fov: this.camera.fov },
      this.field,
      { x: this.ballPos.x, z: this.ballPos.z },
      this.field.hole.distanceM,
      this.camera.aspect,
    );
    this.flyover = startFlyoverState(plan);
    this.flyoverReturn = {
      pos: c.clone(),
      look: l.clone(),
      fov: this.camera.fov,
    };
    this.aimLine.visible = false;
    this.aimChevronMesh.visible = false;
    this.hud.setFlyoverActive(true);
    this.hud.showCallout("Överflygning", "Flyover");
  }

  /**
   * End the flyover. `snap` is for a shot or a ball action, which takes the camera at once;
   * otherwise the camera is already back on the starting view.
   */
  private stopFlyover(snap = true): void {
    if (!this.flyover) return;
    this.fadeRelease = snap ? flyoverFade(this.flyover) : 0;
    this.flyover = null;
    this.flyoverHide.restore();
    this.hud.setFlyoverActive(false);
    if (!snap && this.flyoverReturn) {
      this.camera.position.copy(this.flyoverReturn.pos);
      this.camCurrentLook.copy(this.flyoverReturn.look);
      if (Math.abs(this.camera.fov - this.flyoverReturn.fov) > 1e-6) {
        this.camera.fov = this.flyoverReturn.fov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.lookAt(this.camCurrentLook);
    } else {
      this.syncCameraToAim();
      this.camera.position.copy(this.camTargetPos);
      this.camCurrentLook.copy(this.camLookAt);
      this.camera.lookAt(this.camCurrentLook);
    }
    this.flyoverReturn = null;
    this.aimChevronMesh.visible = true;
    this.updateAimLine();
  }

  /**
   * One frame of the flyover: the camera lifts off behind the tee, follows the centre line of the
   * hole high over fairway, hazards and water with a slow drift from side to side, and comes down
   * towards the green with the flag in the middle of the picture; it holds there a moment and
   * returns to the ball.
   */
  private stepFlyover(dt: number): void {
    const fo = this.flyover;
    if (!fo) return;
    advanceFlyover(fo, dt);
    // Show the green and flag unobstructed during the final hold.
    this.hud.setFlyoverEnding(fo.plan.holdS > 0 && fo.t >= fo.plan.legS - 0.4 && !fo.fadeCut);
    const pose = flyoverPose(fo);
    this.camera.position.set(pose.px, pose.py, pose.pz);
    this.camCurrentLook.set(pose.lx, pose.ly, pose.lz);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.camCurrentLook);
    if (Math.abs(this.camera.fov - pose.fov) > 1e-4) {
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
    if (fo.done) this.stopFlyover(false);
    else if (this.flyover) {
      const hole = this.field.hole;
      const gx = hole.greenPos[0], gz = hole.greenPos[1];
      const dx = gx - hole.teePos[0], dz = gz - hole.teePos[1];
      const dl = Math.hypot(dx, dz) || 1;
      // landmark buildings beyond the green stay visible
      // only the landmark building, when it stands beyond the green, is kept
      this.flyoverHide.setKeepTest((x, z) => ((x - gx) * dx + (z - gz) * dz) / dl > 0);
      const [px, pz] = this.field.pinPos;
      this.flySight.set(px, this.field.sampleHeight(px, pz) + 1.5, pz);
      this.flyoverHide.update(this.builtFoliage?.group ?? null, this.camera, dt, 16 / 9, this.flySight, (x, z) => ((x - gx) * dx + (z - gz) * dz) / dl > 0);
    }
    this.updatePinBeaconOverlay();
    if (this.field?.hole.skyIslands || this.routeTags.length) this.updateSkyRoutes();
  }

  // ---------------------------------------------------------------------------
  // Ball actions (menu section "Boll")
  // ---------------------------------------------------------------------------

  private ballAction(action: BallAction): void {
    if (this.inFlight || this.session.roundFinished || !this.field) return;
    if (this.flyover) this.stopFlyover();
    if (action === "mulligan") {
      this.takeMulligan();
      return;
    }
    const lie = this.getActiveLie();
    if (lie.holed) return;
    const [pinX, pinZ] = this.field.pinPos;
    const playable = (x: number, z: number): boolean => {
      const b = this.field.bounds;
      if (x < b.minX + 6 || x > b.maxX - 6 || z < b.minZ + 6 || z > b.maxZ - 6) return false;
      const surf = this.field.sampleSurface(x, z);
      return surf !== "water" && surf !== "bunker" && surf !== "cliff";
    };
    const place = (x: number, z: number, penalty: number, sv: string, en: string): void => {
      lie.pos.set(x, this.field.sampleHeight(x, z) + 0.16, z);
      lie.strokes += penalty;
      this.mulligan = null;
      this.shotOptions = null;
      this.hqTracer.reset();
      this.tracer.clear();
      this.hud.hideShotTelemetry();
      this.syncBallToActivePlayer(true);
      this.hud.sync(this.session);
      this.renderRoundStats();
      this.hud.showCallout(sv, en);
    };
    const bx = lie.pos.x;
    const bz = lie.pos.z;
    if (action === "tee") {
      {
        const myTee = this.teeSpotFor(this.session.activePlayerIndex);
        place(myTee.x, myTee.z, 0, "Bollen tillbaka på tee", "Ball back on the tee");
      }
    } else if (action === "fairway") {
      const here = this.field.sampleSurface(bx, bz);
      if (here === "fairway" || here === "green" || here === "fringe") {
        this.hud.showCallout("Bollen ligger redan på klippt gräs", "The ball already lies on mown grass");
        return;
      }
      // the nearest point of the centre line that is fairway: start abreast of the ball and walk
      // back towards the tee past greens, sand and water
      const S = this.field.samples;
      let near = 0;
      let best = Infinity;
      for (let i = 0; i < S.length; i++) {
        const d = (S[i].x - bx) * (S[i].x - bx) + (S[i].z - bz) * (S[i].z - bz);
        if (d < best) {
          best = d;
          near = i;
        }
      }
      let pick = -1;
      for (let i = near; i >= 0; i--) {
        if (this.field.sampleSurface(S[i].x, S[i].z) === "fairway") {
          pick = i;
          break;
        }
      }
      if (pick < 0) {
        const myTee = this.teeSpotFor(this.session.activePlayerIndex);
        place(myTee.x, myTee.z, 0, "Bollen tillbaka på tee", "Ball back on the tee");
      }
      else place(S[pick].x, S[pick].z, 0, "Bollen flyttad till fairway", "Ball moved to the fairway");
    } else if (action === "drop-side") {
      // two club lengths to the side, towards the hole's centre line, never nearer the flag
      const cl = this.field.closestOnCenterline(bx, bz);
      let dx = cl.alongX - bx;
      let dz = cl.alongZ - bz;
      const toPinL = Math.hypot(pinX - bx, pinZ - bz) || 1;
      const px = (pinX - bx) / toPinL;
      const pz = (pinZ - bz) / toPinL;
      const along = dx * px + dz * pz;
      dx -= px * along;
      dz -= pz * along;
      let l = Math.hypot(dx, dz);
      if (l < 0.2) {
        dx = -pz;
        dz = px;
        l = 1;
      }
      dx /= l;
      dz /= l;
      let x = bx + dx * 2;
      let z = bz + dz * 2;
      for (let i = 0; i < 12 && !playable(x, z); i++) {
        x += dx * 2;
        z += dz * 2;
      }
      if (!playable(x, z)) return;
      place(x, z, 1, "Sidodropp: +1 slag", "Side drop: +1 stroke");
    } else if (action === "drop-back") {
      // back on the line from the flag through the ball
      const l = Math.hypot(bx - pinX, bz - pinZ) || 1;
      const dx = (bx - pinX) / l;
      const dz = (bz - pinZ) / l;
      let x = bx + dx * 10;
      let z = bz + dz * 10;
      for (let i = 0; i < 16 && !playable(x, z); i++) {
        x += dx * 5;
        z += dz * 5;
      }
      if (!playable(x, z)) return;
      place(x, z, 1, "Dropp bakåt på flagglinjen: +1 slag", "Drop back on the flag line: +1 stroke");
    } else if (action === "pickup") {
      // pick up: the hole goes down as the stroke cap and play moves on
      lie.strokes = Math.max(lie.strokes, this.maxStrokes());
      this.shotBonusPoints = 0;
      this.ballPos.copy(lie.pos);
      this.mulligan = null;
      this.shotOptions = null;
      this.hud.hideShotTelemetry();
      this.handleHoled(false, true);
      this.renderRoundStats();
    }
  }

  /** Replay the last shot from where it was hit (single player rounds). */
  private takeMulligan(): void {
    const m = this.mulligan;
    if (!getRoundSetup().mulligans) return;
    if (!m || this.inFlight || this.session.players.length !== 1 || m.hole !== this.field.hole.holeNumber) return;
    const lie = this.playerLies[m.player];
    if (!lie || lie.holed) return;
    lie.pos.copy(m.pos);
    lie.strokes = m.strokes;
    lie.bonusPoints = m.bonus;
    const active = getActivePlayer(this.session);
    active.shotsTaken = m.shotsTaken;
    active.score = m.score;
    this.roundStats.undoLast();
    this.mulligan = null;
    this.shotOptions = null;
    this.hud.setShotOptions(false);
    this.mulligansTaken++;
    this.hud.setMulliganCount(this.mulligansTaken);
    this.hqTracer.reset();
    this.tracer.clear();
    this.hud.hideShotTelemetry();
    this.syncBallToActivePlayer(true);
    this.hud.sync(this.session);
    this.renderRoundStats();
  }

  /** The hole and its look, for Swingworld HQ (core/hq.ts); null where HQ does not draw: the drawn looks and the other courses. */
  hqKey(): string | null {
    if (!hqDraws(this.cfg.id)) return null;
    const isBlock = this.visualStyle === "block";
    const isCartoon = this.visualStyle === "cartoon";
    if (this.visualStyle !== "realistic" && !isBlock && !isCartoon) return null;
    // Three different junior starts can all be orange. Refresh the scene when the lie changes.
    const teeIds = this.playerLies.map((_, i) => {
      const { id, spot } = this.teeOf(i);
      return id === "orange" ? id + "@" + spot.x.toFixed(2) + "_" + spot.z.toFixed(2) : id;
    }).join(",");
    const season = getSeason(this.defaultSeason());
    const styleTag = isBlock ? "block" : isCartoon ? (season === "autumn" ? "cartoon-autumn" : "cartoon") : season;
    return `${this.field.hole.skyIslands ? "wind-gate" : this.cfg.id}/${this.field.hole.holeNumber}/${styleTag}/${getRoundSetup().timeOfDay}/${teeIds}`;
  }

  hqHole(): ArrayBuffer {
    const extraTees: HqTeeMarker[] = [];
    for (let i = 0; i < this.playerLies.length; i++) {
      const { spot, id } = this.teeOf(i);
      extraTees.push({
        id,
        x: spot.x,
        y: this.field.sampleHeight(spot.x, spot.z),
        z: spot.z,
        heading: this.computeAutoAimHeading(spot.x, spot.z),
        ahead: 0,
      });
    }
    return buildHqHole(this.field, this.hqKey() ?? "", {
      studyRoutes: this.studyRoutes,
      autumn: getSeason(this.defaultSeason()) === "autumn",
      block: this.visualStyle === "block",
      cartoon: this.visualStyle === "cartoon",
      timeOfDay: getRoundSetup().timeOfDay,
      sun: this.realistic.sunDir,
      ground: getRealisticGroundData(this.field),
      collisionTrees: this.builtFoliage?.obstacles,
      summerStudy: this.field.ridgeStudy,
      extraTees,
    });
  }

  hqOver(): boolean { return this.session.roundFinished; }

  hqFrame(): HqFrame {
    // (as render() does: the ball is set down on the turf, at a size the camera can show)
    const ballR = this.placeBallMesh(this.ctx.renderer?.domElement?.height);
    const b = this.ballMesh.position;
    const c = this.camera.position;
    const l = this.camCurrentLook;
    const [pinX, pinZ] = this.field.pinPos;
    const hole = this.field.hole;
    const player = getActivePlayer(this.session);
    const strokes = this.getActiveLie().strokes;
    const toPin = Math.hypot(pinX - this.ballPos.x, pinZ - this.ballPos.z);
    const surf: CourseSurface = strokes === 0 ? "tee" : this.field.sampleSurface(this.ballPos.x, this.ballPos.z);
    const elevM = this.field.sampleHeight(pinX, pinZ) - this.field.sampleHeight(this.ballPos.x, this.ballPos.z);
    const playsLike = Math.max(1, toPin + elevM * 1.15);
    const suggestedClub = this.suggestClub(playsLike, toPin, surf);
    const pinHeading = Math.atan2(pinX - this.ballPos.x, -(pinZ - this.ballPos.z));
    let aimDiff = ((this.aimHeading - pinHeading + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (aimDiff < -Math.PI) aimDiff += Math.PI * 2;
    const pars = this.cfg.holes.map((h) => h.par);
    const toPar = getPlayerToPar(player, pars);
    const totalStrokes = getPlayerTotalStrokes(player);
    const lang = getLocale() === "en" ? "en" : "sv";
    const season = getSeason(this.defaultSeason());
    const dxShot = this.ballPos.x - this.shotStartPos.x;
    const dzShot = this.ballPos.z - this.shotStartPos.z;
    const totalShotM = Math.hypot(dxShot, dzShot);
    const showTel = this.inFlight || (this.shotCarryM > 1.5 && totalShotM > 1.5);
    const tel = showTel
      ? (() => {
          const st = this.shotTelemetry(this.inFlight);
          return {
            carry: Math.round(st.carryM * 10) / 10,
            total: Math.round(st.totalM * 10) / 10,
            ballSpd: Math.round(st.ballSpeedMs * 10) / 10,
            launch: Math.round((st.launchDeg ?? 0) * 10) / 10,
            spin: Math.round(st.totalSpinRpm ?? 0),
            peak: Math.round(st.peakM * 10) / 10,
            offline: Math.round(st.offlineM * 10) / 10,
          };
        })()
      : undefined;
    return {
      t: this.elapsed,
      ball: [b.x, b.y, b.z],
      ballR,
      flying: this.inFlight,
      cam: [c.x, c.y, c.z],
      look: [l.x, l.y, l.z],
      fov: this.camera.fov,
      flyover: !!this.flyover,
      blockMotion: this.visualStyle === "block" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
      blockBurst: this.visualStyle === "block" && this.elapsed - this.burstAt < .24 ? this.blockBurst : undefined,
      blockArrival: this.visualStyle === "block" && strokes === 0 && !this.inFlight && !this.flyover &&
        !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
      wind: [this.wind.dirRad, this.wind.speedMs],
      title: `${L("HÅL", "HOLE")} ${hole.holeNumber}  ·  PAR ${hole.par}`,
      info: `${player.name}  ·  ${L("slag", "stroke")} ${this.inFlight ? strokes : strokes + 1}`,
      toPin,
      shot: this.shotCarryM > 0 ? `${L("Carry", "Carry")} ${Math.round(this.shotCarryM)} m` : "",
      callout: this.hud.calloutShown(),
      over: this.hqOver(),
      lang,
      course: L(this.cfg.hudTheme.titleSv, this.cfg.hudTheme.titleEn),
      holeNum: hole.holeNumber,
      par: hole.par,
      stroke: this.inFlight ? strokes : strokes + 1,
      player: player.name,
      toPar,
      season,
      lie: surf,
      club: suggestedClub,
      playsLike: Math.round(playsLike),
      elevM: Math.round(elevM * 10) / 10,
      aimHeading: this.aimHeading,
      aimOffsetDeg: Math.round((aimDiff * 180) / Math.PI),
      putting: this.putting,
      greenGrid: this.greenGridOn,
      puttAimOffsetM: this.puttRead?.aimOffsetM,
      tel,
      card: {
        pars,
        scores: player.strokesByHole.slice(0, pars.length),
        holeIdx: this.session.currentHole,
        totalStrokes,
        toPar,
      },
      markers: this.hqMarkers(),
      fade: Math.round(this.currentFade() * 1000) / 1000,
    };
  }

  /**
   * World-locked markers for Unreal HQ to draw on its own rendered frame: the pin distance card
   * over the flagstick and the click-to-aim landing point. Only their 3D spots and labels travel,
   * so they stay fixed on the course however late the message or the web overlay arrives.
   */
  private hqMarkers(): NonNullable<HqFrame["markers"]> {
    const out: NonNullable<HqFrame["markers"]> = {};
    if (!this.field) return out;
    // the flag marker stays up through the flyover (its distance is from the ball, not the camera)
    const idle = !this.session.roundFinished;
    const [pinX, pinZ] = this.field.pinPos;
    const pinY = this.field.sampleHeight(pinX, pinZ);
    const dist = Math.hypot(pinX - this.ballPos.x, pinZ - this.ballPos.z);
    if (idle && this.pinMarkerShown()) {
      const elevDelta = this.inFlight
        ? pinY - (this.ballPos.y - 0.14)
        : pinY - this.field.sampleHeight(this.ballPos.x, this.ballPos.z);
      const fmt = formatPinBeacon(dist, elevDelta, getLocale() !== "en");
      // Unreal flagstick is 2.38 m tall; the pointer tip sits right above the finial (2.65 m).
      out.pin = { x: pinX, y: pinY + 2.65, z: pinZ, baseY: pinY, distText: fmt.distText, elevText: fmt.elevText, elevDir: fmt.elevDir };
    }
    const aim = idle ? this.aimClick.hqState() : null;
    if (aim) {
      out.aim = {
        x: aim.x, y: aim.y, z: aim.z, age: Math.round(aim.age * 1000) / 1000,
        distText: aim.distText, elevText: aim.elevText, elevDir: aim.elevDir, remainText: aim.remainText,
      };
    }
    return out;
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.hud.setFlyoverFade(this.hqDrawsMarkers() ? 0 : this.currentFade());
    this.updatePinBeaconOverlay();
    if (this.field?.hole.skyIslands || this.routeTags.length) this.updateSkyRoutes();
    this.horizonPanorama.position.copy(this.camera.position);
    this.horizonPanorama.position.y += 96 * this.horizonPanorama.scale.y;
    const ballRadius = this.placeBallMesh(renderer.domElement?.height);
    if (this.visualStyle === "realistic") {
      this.realistic.setBall(this.ballMesh.position, ballRadius, !this.inFlight);
      this.realistic.render(renderer);
      return;
    }
    this.aaa.ensure(renderer);
    renderer.toneMappingExposure = 1.12;
    renderer.render(this.scene, this.camera);
  }

  /**
   * Drawing only. The simulation carries the ball a fixed 15 cm above the height field; the drawn
   * ball is a real one (42.67 mm, or the least the camera can show, see fitGolfBallToView), so it is
   * set down from there until its foot is on the turf. On a slope the nearest point of the ground is
   * closer than the ground straight below, so there the ball is raised until it just touches (on a
   * steep bunker face or lip it was otherwise drawn sunk into the turf). `ballPos`, and with it
   * every bit of physics, scoring and lie, is left exactly as it was. Returns the drawn radius (m).
   */
  private placeBallMesh(viewHeightPx?: number): number {
    // (between two steps of its flight the ball is drawn on its way to the next: see drawnBall)
    const at = this.drawnBall();
    const radius = fitGolfBallToView(this.ballMesh, this.camera, at, viewHeightPx || undefined);
    let lift = radius;
    if (this.field) {
      const off = at.y - this.field.sampleHeight(at.x, at.z);
      // a ball lying or rolling on the ground (not in the air, not down in the cup)
      if (off >= 0.12 && off <= 0.2) {
        const n = this.field.sampleNormal(at.x, at.z, this.tmpNormal);
        lift = radius / Math.max(0.55, n.y) + 0.004;
      }
    }
    this.ballMesh.position.set(at.x, at.y - BALL_CARRY_M + lift, at.z);
    const age = (performance.now() - this.touchdown) / 850;
    const pulse = this.touchdown > 0 && !this.inFlight && age < 1;
    if (this.rescue?.shelfLift !== undefined || pulse) {
      if (!this.rescueRing) {
        this.rescueRing = new THREE.Mesh(new THREE.RingGeometry(.78, 1, 40),
          new THREE.MeshBasicMaterial({ color: 0xffc42c, toneMapped: false, depthWrite: true }));
        this.rescueOutline = new THREE.Mesh(new THREE.RingGeometry(1,1.24,40),
          new THREE.MeshBasicMaterial({ color: 0x142440, toneMapped: false }));
        this.rescueRing.add(this.rescueOutline);
        this.scene.add(this.rescueRing);
      }
      // The grounded ball sits only one radius above the turf. Draw the
      // larger touchdown indicator last to keep its lower half visible.
      for (const part of [this.rescueRing, this.rescueOutline!]) {
        part.material.transparent = pulse;
        part.material.depthTest = !pulse;
        part.material.depthWrite = !pulse;
        part.renderOrder = pulse ? 10 : 0;
      }
      this.rescueRing.visible = true;
      this.rescueRing.position.copy(this.ballMesh.position);
      this.rescueRing.quaternion.copy(this.camera.quaternion);
      this.rescueRing.scale.setScalar(radius * (pulse ? 3.2 + 1.2*Math.sin(Math.PI*age) : 3.2));
    } else if (this.rescueRing) this.rescueRing.visible = false;
    return radius;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    // (how far back the eye is on the tee goes by the shape of the picture)
    if (this.field && !this.inFlight && !this.flyover && this.playerLies.length > 0 && this.standingOnTee()) this.syncCameraToAim();
  }

  dispose(): void {
    this.prevHoleResults.reset();
    // the look picked for this round is not kept for the next
    releaseCourseLook(this.id);
    this.ctx.renderer?.domElement.removeEventListener("wheel", this.onFreeWheel);
    window.removeEventListener("keydown", this.onZoomKeyDown, true);
    window.removeEventListener("keyup", this.onZoomKeyUp, true);
    window.removeEventListener("blur", this.onZoomLookRelease);
    document.removeEventListener("visibilitychange", this.onZoomLookRelease);
    this.endZoomDrag();
    this.setZoomCursor(null);
    window.removeEventListener("wheel", this.onZoomWheel, { capture: true } as EventListenerOptions);
    this.restoreZoomBase();
    this.zoomHud?.dispose();
    this.zoomHud = null;
    this.freeDrag = null;
    window.removeEventListener("pointermove", this.onFreeDragMove);
    window.removeEventListener("pointerup", this.onFreeDragEnd);
    window.removeEventListener("pointercancel", this.onFreeDragEnd);
    this.dropAllLooks();
    this.teeCap.dispose();
    this.teeFoot.dispose();
    for (const paint of this.capPaints.values()) paint.dispose();
    this.footPaint.dispose();
    this.findBoard?.dispose();
    this.blades.dispose();
    this.puttGrid.dispose();
    this.minimap.dispose();
    this.aimClick.dispose();
    for (const tag of this.routeTags) tag.remove();
    this.rescueOutline?.geometry.dispose();
    this.rescueOutline?.material.dispose();
    this.rescueRing?.geometry.dispose();
    this.rescueRing?.material.dispose();
    this.tracer.dispose();
    this.hqTracer.dispose();
    this.hqPuttGrid.dispose();
    this.hud.dispose();
    this.horizonPanorama.geometry.dispose();
    (this.horizonPanorama.material as THREE.MeshBasicMaterial).dispose();
    this.realisticSky.dispose();
    this.unsubDynamics?.();
    this.unsubDynamics = null;
    this.statsEl?.remove();
    this.statsEl = null;
    this.realistic.dispose();
    this.aaa.dispose();
  }
}

