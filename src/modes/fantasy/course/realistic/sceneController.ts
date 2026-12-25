import * as THREE from "three";
import type { CourseThemeId } from "../courseTypes";
import { getSeason } from "../golfLaunchOptions";
import { getRealisticBiomeProfile, type RealisticBiomeProfile } from "./biomeProfiles";
import { DEFAULT_REALISTIC_FRAME, getRealisticPipeline, type RealisticFrameSettings } from "./renderPipeline";
import {
  createRealisticHdriDome,
  getRealisticSky,
  REALISTIC_HORIZON_COLOR,
  realisticSkyExposure,
  realisticSkyGain,
  realisticSkyLight,
  realisticSunColor,
  skyRotationForSunAzimuth,
  sunDirectionForRotation,
  type RealisticSkyDome,
} from "./sky";
import type { RealisticSkyId } from "./assetManifest";
import { RealisticSunShadows } from "./sunShadows";
import { realisticView, usePcfShadowType } from "./viewState";
import { REALISTIC_NO_REFLECT_LAYER } from "./water";

// ============================================================================
// One object that switches a scene between the stylised look and the photoreal
// renderer: HDRI sky + IBL, cascaded sun shadows, and the HDR post pipeline.
// ============================================================================

type SavedLight = { light: THREE.Light; visible: boolean };

/**
 * How far the photoreal camera sees (m). The horizon ridges stand up to a kilometre from a tee and
 * the game's own far plane (780 m) cut them off: the hills beyond the green were missing, and the
 * rim of the ones beside the hole, lying just short of the far plane, was read as sky by the haze
 * pass and drawn unhazed, as a dark line along the skyline.
 */
const REALISTIC_FAR_M = 2400;

const GOLDEN_HAZE = new THREE.Color(0.9, 0.72, 0.52);

export class RealisticSceneController {
  readonly sunDir = new THREE.Vector3(0.5, 0.6, 0.4).normalize();
  readonly frame: RealisticFrameSettings;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private enabled = false;
  private shadows: RealisticSunShadows | null = null;
  private dome: RealisticSkyDome | null = null;
  /** Warm light bounced off sunlit turf and soil: keeps the shade from going cold blue. */
  private bounce: THREE.HemisphereLight | null = null;
  /** Soft contact shade that anchors the ball in the grass. */
  private ballShade: THREE.Mesh | null = null;
  private fpsEl: HTMLDivElement | null = null;
  private fpsMs = 16.7;
  private fpsFrames = 0;
  private guardMs = 16.7;
  private guardSlowFrames = 0;
  /** Cost of one whole frame (ms, CPU + GPU) above which 60 fps cannot be held. Public for live tuning and tests. */
  guardBudgetMs = 15.5;
  /** Frames left in the running cost probe (0 = not probing) and the cheapest frame it has seen. */
  private guardProbe = 0;
  private guardProbeMin = Infinity;
  /** Frames to wait before the guard looks again. */
  private guardHold = 0;
  /** Result of the last probe (ms), -1 before the first one. */
  guardLastCostMs = -1;
  private readonly guardPx = new Uint8Array(4);
  private savedLights: SavedLight[] = [];
  private savedFog: THREE.Scene["fog"] = null;
  private savedEnvironment: THREE.Texture | null = null;
  private savedBackground: THREE.Scene["background"] = null;
  private savedFar = 0;
  private rotationY = 0;
  /** Angle between the line of play and the sun (see setSunFromHeading); set by the time of day. */
  private sunOffAxis = 2.5;
  private lastTime = 0;
  private dt = 1 / 60;
  private lastRenderer: THREE.WebGLRenderer | null = null;
  private biome: RealisticBiomeProfile = getRealisticBiomeProfile("autumn-ridge");

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    this.camera = camera;
    this.frame = {
      ...DEFAULT_REALISTIC_FRAME,
      sunDir: this.sunDir,
      // warm, sunlit haze rather than the cold blue of the open sky
      fogColor: REALISTIC_HORIZON_COLOR.clone().multiplyScalar(0.82).lerp(new THREE.Color(0.95, 0.8, 0.6), 0.42),
      fogDensity: 0.00065,
      fogSunColor: new THREE.Color(1.25, 1.05, 0.78),
      hazeSpectrum: DEFAULT_REALISTIC_FRAME.hazeSpectrum.clone(),
      cloudWind: DEFAULT_REALISTIC_FRAME.cloudWind.clone(),
      whiteBalance: new THREE.Color(1, 1, 1),
    };
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("dev") === "1") {
      // dev-only handle for live tuning of the photoreal look from the console
      (window as unknown as Record<string, unknown>).__realistic = this;
    }
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Current scale on the tree LOD distances (1 = as authored; lowered by the frame-time guard). */
  get treeLodScale(): number {
    return realisticView.lodScale;
  }

  /** Switch the photoreal renderer on or off. `ownLights` are the stylised scene lights to mute. */
  setEnabled(enabled: boolean, ownLights: THREE.Light[]): void {
    if (enabled === this.enabled) {
      if (enabled) {
        // other code may have re-applied fog / light settings: keep our state authoritative
        this.scene.fog = null;
        for (const l of ownLights) l.visible = false;
      }
      return;
    }
    this.enabled = enabled;
    realisticView.lodScale = 1;
    realisticView.ball.set(0, -1e4, 0);
    this.guardMs = 16.7;
    this.guardSlowFrames = 0;
    this.guardProbe = 0;
    this.guardHold = 0;
    this.guardLastCostMs = -1;
    if (enabled) {
      if (realisticView.renderer) usePcfShadowType(realisticView.renderer);
      this.savedLights = ownLights.map((light) => ({ light, visible: light.visible }));
      for (const l of ownLights) l.visible = false;
      this.savedFog = this.scene.fog;
      this.savedEnvironment = this.scene.environment;
      this.savedBackground = this.scene.background;
      this.scene.fog = null;
      this.scene.background = null;
      this.savedFar = this.camera.far;
      if (this.camera.far < REALISTIC_FAR_M) {
        this.camera.far = REALISTIC_FAR_M;
        this.camera.updateProjectionMatrix();
      }
      this.shadows = new RealisticSunShadows(this.scene, this.camera);
      this.dome = createRealisticHdriDome();
      this.scene.add(this.dome.mesh);
      this.bounce = new THREE.HemisphereLight(new THREE.Color(0.9, 0.6, 0.25), new THREE.Color(0.75, 0.62, 0.3), 1);
      this.scene.add(this.bounce);
      this.ballShade = createBallShade();
      this.ballShade.visible = false;
      this.scene.add(this.ballShade);
      this.camera.layers.enable(REALISTIC_NO_REFLECT_LAYER);
      this.applyBiome();
      this.applySun();
    } else {
      for (const s of this.savedLights) s.light.visible = s.visible;
      this.savedLights = [];
      this.shadows?.dispose();
      this.shadows = null;
      if (this.bounce) {
        this.scene.remove(this.bounce);
        this.bounce.dispose();
        this.bounce = null;
      }
      if (this.ballShade) {
        this.scene.remove(this.ballShade);
        this.ballShade.geometry.dispose();
        (this.ballShade.material as THREE.Material).dispose();
        this.ballShade = null;
      }
      if (this.dome) {
        this.scene.remove(this.dome.mesh);
        this.dome.dispose();
        this.dome = null;
      }
      if (this.savedFar > 0 && this.camera.far !== this.savedFar) {
        this.camera.far = this.savedFar;
        this.camera.updateProjectionMatrix();
      }
      this.scene.fog = this.savedFog;
      this.scene.environment = this.savedEnvironment;
      this.scene.background = this.savedBackground;
      this.scene.environmentRotation.set(0, 0, 0);
      this.scene.userData.__aaaSkyApplied = null;
    }
  }

  /**
   * Place the sun relative to the direction of play.
   * @param heading tee heading (radians, 0 = towards -Z, positive towards +X)
   * @param offAxis angle between the view direction and the sun (0 = straight ahead, PI = behind the player).
   *   The default puts the low sun behind the player's shoulder: the hole is front-lit and the tree
   *   shadows rake across the fairway instead of burying the whole corridor in shade.
   */
  setSunFromHeading(heading: number, offAxis = this.sunOffAxis): void {
    const vx = Math.sin(heading);
    const vz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    const sx = vx * Math.cos(offAxis) + rx * Math.sin(offAxis);
    const sz = vz * Math.cos(offAxis) + rz * Math.sin(offAxis);
    this.rotationY = skyRotationForSunAzimuth(Math.atan2(sz, sx), this.skyId);
    sunDirectionForRotation(this.rotationY, this.sunDir, this.skyId);
    // The light keeps its sky's bearing but comes in at the hour's own height (the sun's disc is
    // beside or behind the player then, so nothing disagrees).
    if (this.sunElevation !== null) {
      const flat = Math.hypot(this.sunDir.x, this.sunDir.z) || 1;
      const c = Math.cos(this.sunElevation);
      this.sunDir.set((this.sunDir.x / flat) * c, Math.sin(this.sunElevation), (this.sunDir.z / flat) * c).normalize();
    }
    this.applySun();
  }

  /**
   * Time of day (Round Settings). Each hour has a captured sky of its own (see REALISTIC_SKIES);
   * this puts that sky up, with its own sun and sky light, and moves the sun around the hole:
   *   morning   - fair-weather cumulus, sun to the side and a little ahead, cool clear light
   *   afternoon - cumulus over the whole sky, sun behind the player and well to the side: the hole is lit, and
   *               every tree and every swell in the ground has a lit side and a shaded one
   *   evening   - a low golden sun under lit cloud, over the player's shoulder
   * Call before setSunFromHeading.
   */
  setTimeOfDay(time: "day" | "morning" | "afternoon" | "evening"): void {
    this.timeOfDay = time;
    // Evening is the golden hour: the sun low over the player's shoulder, so every tree lays a long
    // shadow across the fairway and every swell in the ground has a lit side and a shaded one.
    // (the afternoon's sun stood almost straight behind the player, 2.5: lit square on from the
    //  camera a wood is a flat green wall and a bank has no form)
    this.sunOffAxis = time === "morning" ? 1.5 : time === "evening" ? 2.05 : time === "day" ? 1.9 : 2.2;
    // daytime: the sun high (about 50 degrees), so shadows are short and most of the hole is in the sun
    this.sunElevation = time === "evening" ? 0.2 : time === "morning" ? 0.42 : time === "day" ? 0.88 : null;
    // (the evening's own sun is golden and the morning's sky cool: the camera's grade only leans the
    //  same way a little, where it used to have to paint the hour onto one afternoon sky)
    this.applyHourGrade();
    this.applyBiome();
  }

  /** The camera's lean for the hour (white balance). Also applied for the hour a round starts on without choosing one. */
  private applyHourGrade(): void {
    const time = this.timeOfDay;
    if (time === "morning") this.frame.whiteBalance.setRGB(0.99, 1.0, 1.03);
    else if (time === "evening") this.frame.whiteBalance.setRGB(1.07, 1.0, 0.9);
    // (midday sun is neutral white; the turf keeps its own fresh green)
    else if (time === "day") this.frame.whiteBalance.setRGB(1.01, 1.0, 0.99);
    // (under the afternoon's bright, neutral cloud the turf read a cold emerald: a sunlit fairway is
    //  a yellower green, and film of such a day leans warm)
    else this.frame.whiteBalance.setRGB(1.04, 1.0, 0.93);
  }

  /** Apply per-course biome atmosphere (sky tint / space dome, fog, sun tint, bounce light). */
  setTheme(theme: CourseThemeId): void {
    this.biome = getRealisticBiomeProfile(theme);
    this.applyBiome();
    if (this.enabled) this.applySun();
  }

  private timeOfDay: "day" | "morning" | "afternoon" | "evening" = "day";
  /** The sky that is up: the hour's own. Daytime is the cloudless sky. (Space has no sky; its light is measured from the cloudless one.) */
  private get skyId(): RealisticSkyId {
    return this.biome.sky.mode === "space" || this.timeOfDay === "day" ? "clear" : this.timeOfDay;
  }
  /** Height of the sun above the horizon (radians) when the hour sets it; null = as in the captured sky. */
  private sunElevation: number | null = null;

  /**
   * Realistic Summer is the bright, sunlit season: the same captured skies and the same biome light
   * as autumn, but a summer canopy is deep green where an autumn one is gold and orange, and the
   * afternoon's cumulus shade lay heavy on it, so summer read as the darkest look of all. In summer
   * the camera opens up, the sun and the sky fill are lifted, the cloud shade is lighter and the sky
   * itself is brighter and a little bluer. Autumn, and Space Hop's own sky, are left as they are.
   */
  private get summerDay(): boolean {
    return this.biome.sky.mode !== "space" && getSeason(this.biome.defaultSeason) === "summer";
  }
  /** The season the light was last set up for (null = not yet). */
  private litSummer: boolean | null = null;

  private applyBiome(): void {
    const s = this.biome.sky;
    const golden = this.timeOfDay === "evening" && s.mode !== "space";
    const summer = this.summerDay;
    this.litSummer = summer;
    // (set here, not only when the hour is chosen: a round that starts on the hour the controller
    //  was made with never chooses one, and the sky depends on the biome too)
    // Realistic Summer used to open the camera, the sun and the sky fill right up so a green canopy
    // would not read dark. On a projector's bounce light that lift turned the whole picture milky and
    // pale. Summer now keeps the exposure of the hour (a touch under it by day), and gets its
    // brightness from the sun while the grade puts the colour and the contrast back.
    this.frame.exposure = DEFAULT_REALISTIC_FRAME.exposure * (this.timeOfDay === "evening" ? 1.08 : this.timeOfDay === "day" ? 1.1 : 1) * realisticSkyExposure(this.skyId) * (summer ? (this.timeOfDay === "day" ? 0.95 : 0.98) : 1);
    const hourContrast = this.timeOfDay === "evening" ? 1.05 : this.timeOfDay === "day" ? 0.97 : 1;
    this.frame.contrast = DEFAULT_REALISTIC_FRAME.contrast * hourContrast * (summer && s.mode !== "space" ? 1.1 : 1);
    this.frame.saturation = DEFAULT_REALISTIC_FRAME.saturation * (summer && s.mode !== "space" ? 1.34 : 1);
    if (s.mode === "space") this.frame.whiteBalance.setRGB(1, 1, 1);
    else this.applyHourGrade();
    this.frame.fogColor.setRGB(s.fogColor[0], s.fogColor[1], s.fogColor[2]);
    this.frame.fogDensity = s.fogDensity;
    this.frame.fogSunColor.setRGB(s.fogSunColor[0], s.fogSunColor[1], s.fogSunColor[2]);
    // (a biome whose air is a colour of its own, dust or sugar or none at all, keeps one even veil of it)
    if (s.hazeSpectrum) this.frame.hazeSpectrum.set(s.hazeSpectrum[0], s.hazeSpectrum[1], s.hazeSpectrum[2]);
    else this.frame.hazeSpectrum.copy(DEFAULT_REALISTIC_FRAME.hazeSpectrum);
    // The shade of clouds drifts over the land: most and deepest under the cumulus of the morning
    // and of the afternoon, a little under the evening's high cloud. (Space has none.)
    const cumulus = this.timeOfDay === "morning" || this.timeOfDay === "afternoon";
    this.frame.cloudCover = cumulus ? 0.45 : DEFAULT_REALISTIC_FRAME.cloudCover;
    this.frame.cloudShade = s.mode === "space" ? 0 : cumulus ? 0.7 : this.timeOfDay === "evening" ? 0.3 : this.timeOfDay === "day" ? 0.18 : DEFAULT_REALISTIC_FRAME.cloudShade;
    if (summer) {
      // a sunny summer day: fewer, lighter cloud shadows, so the fairway stays in the sun
      this.frame.cloudCover *= 0.7;
      this.frame.cloudShade *= 0.6;
      // clear summer air: far less of the pale veil that greyed the woods and the far fairway.
      // The afternoon's cumulus air is trimmed a little further than midday; the evening's own
      // density is set again below, after the golden hour puts its haze back.
      const afternoon = this.timeOfDay === "afternoon";
      this.frame.fogDensity = s.fogDensity * (golden ? 0.42 : afternoon ? 0.42 : 0.5);
      this.frame.fogMax = golden ? 0.55 : afternoon ? 0.56 : 0.62;
      this.frame.horizonVeil = 0.3;
      if (!golden) {
        // the haze takes the blue of the sky instead of the warm grey that milked distant greens
        const blueHaze = new THREE.Color(0.5, 0.66, 0.9);
        this.frame.fogColor.lerp(blueHaze, 0.55);
      }
    } else {
      this.frame.fogMax = DEFAULT_REALISTIC_FRAME.fogMax;
      this.frame.horizonVeil = 1;
    }
    if (golden) {
      // The golden hour is golden through and through: the low sun lights the air itself, so the
      // veil between the eye and a wood is warm too, not the thin blue of midday air.
      if (!s.hazeSpectrum) this.frame.hazeSpectrum.set(0.78, 0.8, 0.84);
      // warm haze hanging in the distance, a sky that has begun to turn, and cooler, weaker fill light
      // so the shaded side of a hill stays shaded
      this.frame.fogColor.lerp(GOLDEN_HAZE, 0.28);
      this.frame.fogSunColor.setRGB(1.0, 0.78, 0.5);
      // (as thick as by day: under the evening's own low sun the camera is opened up, and haze
      //  thickened as well washed the far end of a hole out)
      // (the evening sky is a real evening: it needs no tint to turn it)
      // Realistic Summer keeps its clearer air here: this line used to put the full daytime haze
      // back, which washed the far trees and the evening sky out to milk.
      this.frame.fogDensity = summer ? s.fogDensity * 0.42 : s.fogDensity;
      this.dome?.setBiome(s.tint, false);
    } else if (summer) {
      // clear blue summer sky: the cloud deck loses its grey-olive cast and the blue comes through
      this.dome?.setBiome([s.tint[0] * 0.9, s.tint[1] * 0.99, s.tint[2] * 1.16], false);
    } else {
      this.dome?.setBiome(s.tint, s.mode === "space");
    }
    this.dome?.setGainScale(summer ? 1.0 : 1);
    if (this.bounce) {
      this.bounce.color.setRGB(s.bounceSky[0], s.bounceSky[1], s.bounceSky[2]);
      this.bounce.groundColor.setRGB(s.bounceGround[0], s.bounceGround[1], s.bounceGround[2]);
      // (under the evening's low sun most of what reaches the shade has come off lit ground and
      //  trees: with the bounce turned down, as it was for the tinted afternoon sky, a fairway in
      //  shadow went black)
      this.bounce.intensity = s.bounceIntensity * (golden ? 1.6 : this.timeOfDay === "day" ? 1.35 : 1) * (summer ? 0.92 : 1);
    }
  }

  private applySun(): void {
    realisticView.sunDir.copy(this.sunDir);
    const s = this.biome.sky;
    // the hour's own sun: the evening's is golden as it was measured, not tinted to be
    const sunCol = realisticSunColor(this.skyId).multiply(new THREE.Color(s.sunTint[0], s.sunTint[1], s.sunTint[2]));
    const golden = this.timeOfDay === "evening" && s.mode !== "space";
    realisticView.sunColor.copy(sunCol);
    realisticSkyLight(this.skyId, realisticView.skyLight);
    this.shadows?.setSun(this.sunDir, sunCol, s.sunIntensity * (golden ? 1.3 : 1) * (this.summerDay ? 1.06 : 1));
    this.scene.environmentRotation.set(0, this.rotationY, 0);
  }

  render(renderer: THREE.WebGLRenderer): void {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (this.enabled) this.updateFps(now);
    if (this.enabled && this.lastTime > 0) this.guardFrameTime(now - this.lastTime);
    this.dt = this.lastTime > 0 ? Math.min(0.1, Math.max(0.001, (now - this.lastTime) / 1000)) : 1 / 60;
    this.lastTime = now;
    if (!this.enabled) {
      renderer.render(this.scene, this.camera);
      return;
    }
    this.lastRenderer = renderer;
    realisticView.renderer = renderer;
    usePcfShadowType(renderer);
    // (switching Sommar / Höst rebuilds the ground and the trees, not the light: follow the season here)
    if (this.litSummer !== this.summerDay) {
      this.applyBiome();
      this.applySun();
    }
    const sky = getRealisticSky(renderer, this.skyId);
    if (sky.envMap && this.scene.environment !== sky.envMap) {
      this.scene.environment = sky.envMap;
      this.scene.userData.__aaaSkyApplied = "realistic-hdri";
    }
    // the sky supplies part of the fill; the biome bounce light supplies the rest
    this.scene.environmentIntensity = this.biome.sky.envIntensity * realisticSkyGain(this.skyId) * (this.summerDay ? 0.86 : 1);
    this.scene.environmentRotation.set(0, this.rotationY, 0);
    this.scene.fog = null;
    this.camera.updateMatrixWorld();
    realisticView.position.setFromMatrixPosition(this.camera.matrixWorld);
    this.camera.getWorldDirection(realisticView.forward);
    realisticView.forward.y = 0;
    if (realisticView.forward.lengthSq() < 1e-6) realisticView.forward.set(0, 0, -1);
    realisticView.forward.normalize();
    this.dome?.update(renderer, this.camera, this.rotationY, this.skyId);
    this.shadows?.update(this.dt);
    this.frame.fogBaseY = realisticView.position.y - 6;
    const probing = this.guardProbe > 0;
    const t0 = probing ? now : 0;
    getRealisticPipeline(renderer).render(this.scene, this.camera, this.frame, this.dt);
    if (probing) this.finishGuardProbe(renderer, t0);
  }

  /**
   * Frame-time guard. The interval between displayed frames is watched; if it stays above the 60 fps
   * budget for two seconds, the guard first measures what a frame really costs (see finishGuardProbe)
   * and only if the frame itself is over budget pulls the tree LOD distances in by 12 % (down to
   * 55 %; the trees cross-fade to their new LOD). It never goes back up within a scene, so the
   * picture cannot pump. Intervals of 45 ms or more are a stepped or stalled page and are ignored.
   */
  private guardFrameTime(intervalMs: number): void {
    if (intervalMs <= 0 || intervalMs >= 45) return;
    this.guardMs += (intervalMs - this.guardMs) * 0.03;
    if (this.guardHold > 0) {
      this.guardHold--;
      return;
    }
    if (this.guardMs <= 18.6) {
      this.guardSlowFrames = 0;
      return;
    }
    if (++this.guardSlowFrames < 120 || realisticView.lodScale <= 0.551 || this.guardProbe > 0) return;
    this.guardProbe = 4;
    this.guardProbeMin = Infinity;
  }

  /**
   * Long intervals between frames do not prove a slow frame: a window in the background, a browser
   * saving power or a 30 / 50 Hz screen all show the same thing while the GPU idles, and giving up
   * tree detail would not buy one frame back. So before acting the guard times four frames from the
   * start of rendering until the GPU has finished them (a one-pixel read-back makes it finish). The
   * first also pays for work still queued and is dropped; the cheapest of the other three is the cost
   * of a frame. Over budget: step the tree LOD down. Under budget: the display is the limit; leave
   * the picture alone and look again in ten seconds.
   */
  private finishGuardProbe(renderer: THREE.WebGLRenderer, t0: number): void {
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.guardPx);
    const cost = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    if (this.guardProbe < 4) this.guardProbeMin = Math.min(this.guardProbeMin, cost);
    if (--this.guardProbe > 0) return;
    this.guardLastCostMs = this.guardProbeMin;
    this.guardSlowFrames = 0;
    this.guardMs = 16.7;
    if (this.guardProbeMin > this.guardBudgetMs) {
      realisticView.lodScale = Math.max(0.55, realisticView.lodScale * 0.88);
      this.guardHold = 60;
    } else {
      this.guardHold = 600;
    }
  }

  /**
   * Tell the renderer where the ball is. While it rests on the ground a soft dark disc is drawn
   * under it, so it reads as sitting in the grass instead of floating on top of it.
   */
  setBall(position: THREE.Vector3, radius: number, grounded: boolean): void {
    realisticView.ball.copy(position);
    const shade = this.ballShade;
    if (!shade) return;
    shade.visible = grounded;
    if (!grounded) return;
    shade.position.set(position.x, position.y - radius + 0.035, position.z);
    shade.scale.setScalar(radius * 2.4);
  }

  /** Real frame time on screen: add `?fps=1` to the address (measured between displayed frames). */
  private updateFps(now: number): void {
    if (typeof document === "undefined") return;
    if (this.fpsEl === null) {
      if (new URLSearchParams(window.location.search).get("fps") !== "1") return;
      const el = document.createElement("div");
      el.style.cssText =
        "position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:9999;padding:4px 10px;border-radius:8px;" +
        "background:rgba(0,0,0,0.72);color:#d9f99d;font:700 13px ui-monospace,monospace;pointer-events:none;";
      document.body.appendChild(el);
      this.fpsEl = el;
    }
    if (this.lastTime > 0) this.fpsMs += (Math.min(250, now - this.lastTime) - this.fpsMs) * 0.05;
    if (++this.fpsFrames % 20 === 0 && this.lastRenderer) {
      const c = this.lastRenderer.domElement;
      this.fpsEl.textContent =
        this.fpsMs.toFixed(1) +
        " ms  " +
        (1000 / this.fpsMs).toFixed(0) +
        " fps  " +
        c.width +
        "x" +
        c.height +
        (this.guardLastCostMs >= 0 ? "  frame " + this.guardLastCostMs.toFixed(1) + " ms" : "") +
        (realisticView.lodScale < 1 ? "  tree LOD " + Math.round(realisticView.lodScale * 100) + "%" : "");
    }
  }

  /** Dev helper: average cost of one full frame in milliseconds (CPU + GPU, waits for the GPU). */
  benchmark(frames = 40): number {
    const renderer = this.lastRenderer;
    if (!renderer || !this.enabled) return -1;
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    this.render(renderer);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
      this.render(renderer);
      // a read-back forces the GPU to finish the frame before the next one is queued
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    return (performance.now() - t0) / frames;
  }

  dispose(): void {
    this.fpsEl?.remove();
    this.fpsEl = null;
    if (this.enabled) this.setEnabled(false, []);
  }
}

function createBallShade(): THREE.Mesh {
  const geo = new THREE.CircleGeometry(1, 28);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        vP = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        float r = length(vP);
        // where the ball touches the turf no light gets in at all: a small, crisp, near-black patch
        // (about two thirds of the ball's radius) inside the wide soft shade of the sky it blocks
        float contact = 1.0 - smoothstep(0.24, 0.31, r);
        float soft = 1.0 - smoothstep(0.18, 1.0, r);
        gl_FragColor = vec4(0.0, 0.0, 0.0, max(contact * 0.8, soft * soft * 0.6));
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  mesh.layers.set(REALISTIC_NO_REFLECT_LAYER);
  return mesh;
}
