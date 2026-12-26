// Zoom & scouting camera (+ / -): the player lifts a broadcast telephoto camera over the ball.
// "+" brings it up and zooms in one step, "-" zooms out one step and puts it away at 1x.
// Pure state + math (no DOM, no three.js), so it can be tested on its own (server/zoomCameraTest.mjs).

/** Crisp zoom steps; 1 is the ordinary view, where the camera is put away. */
export const ZOOM_STEPS: readonly number[] = [1.0, 1.8, 3.0, 4.5, 6.5];
export const MAX_ZOOM_STEP = ZOOM_STEPS.length - 1;
/** Vertical field of view at the strongest zoom (deg). */
export const MAX_ZOOM_FOV_DEG = 20;
/** The eye never glides further than this toward the target (m). */
export const SCOUT_MAX_FORWARD_M = 60;
/** ...nor more than this share of the way to it, so the target stays ahead of the lens. */
export const SCOUT_MAX_SHARE = 0.45;
/** How much the eye rises while scouting, at full zoom (m). */
export const SCOUT_RISE_M = 3.2;
/** Spring rate of the critically damped zoom easing (1/s). */
export const ZOOM_OMEGA = 9;
/** Explorer free-look limits while the camera is up (rad). */
export const LOOK_YAW_LIMIT = 1.15;
export const LOOK_PITCH_MIN = -0.3;
export const LOOK_PITCH_MAX = 0.38;
/** Drag sensitivity at the first zoom step (rad per px). */
export const LOOK_DRAG_RAD_PER_PX = 0.0024;
/** Keyboard look speed at the first zoom step (rad per s). */
export const LOOK_KEY_RAD_PER_S = 0.8;
/** Easing rate of the free-look (1/s). */
export const LOOK_EASE = 11;
/** Below this the look counts as centred (rad). */
export const LOOK_CENTER_EPS = 0.012;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * How much a drag or key press turns the look, relative to the first zoom step: the stronger the
 * telephoto, the steadier the pan, so 6.5x never feels twitchy.
 */
export function lookSensitivity(zoom: number): number {
  return clamp(ZOOM_STEPS[1] / Math.max(ZOOM_STEPS[1], zoom), 0.22, 1);
}

/**
 * Turn a look point round the eye by yaw (about world Y, + = to the right) and pitch (+ = up),
 * keeping the distance to the look point. Returns the new look point.
 */
export function rotateLook(
  pos: { x: number; y: number; z: number },
  look: { x: number; y: number; z: number },
  yaw: number,
  pitch: number,
): { x: number; y: number; z: number } {
  const dx = look.x - pos.x;
  const dy = look.y - pos.y;
  const dz = look.z - pos.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4 || (Math.abs(yaw) < 1e-6 && Math.abs(pitch) < 1e-6)) return { x: look.x, y: look.y, z: look.z };
  const heading = Math.atan2(dx, -dz) + yaw;
  const horiz = Math.hypot(dx, dz);
  const p = clamp(Math.atan2(dy, horiz) + pitch, -1.35, 1.35);
  const cp = Math.cos(p);
  return {
    x: pos.x + Math.sin(heading) * cp * len,
    y: pos.y + Math.sin(p) * len,
    z: pos.z - Math.cos(heading) * cp * len,
  };
}

export type ZoomKeyKind = "in" | "out" | "escape" | null;

/** Which zoom action a key press asks for, if any (+, =, numpad +, -, numpad -, Esc). */
export function zoomKeyKind(e: { key: string; code?: string; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }): ZoomKeyKind {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd" || e.key === "Add") return "in";
  if (e.key === "-" || e.key === "_" || e.code === "NumpadSubtract" || e.key === "Subtract") return "out";
  if (e.key === "Escape") return "escape";
  return null;
}

export function zoomAtStep(step: number): number {
  const i = Math.max(0, Math.min(MAX_ZOOM_STEP, Math.round(step)));
  return ZOOM_STEPS[i];
}

export class ZoomCamera {
  /** Step the player has chosen (0 = put away). */
  step = 0;
  /** Eased zoom factor, 1 at rest. */
  current = 1;
  private velocity = 0;
  /** Explorer free-look: where the player wants to look, and the eased look actually shown (rad). */
  targetYaw = 0;
  targetPitch = 0;
  yaw = 0;
  pitch = 0;
  /** Held keyboard look: -1 left / +1 right, -1 down / +1 up. */
  private holdYaw = 0;
  private holdPitch = 0;

  /** The look is turned away from the player's aim line (or on its way back). */
  get lookOffCenter(): boolean {
    return (
      Math.abs(this.targetYaw) > LOOK_CENTER_EPS ||
      Math.abs(this.targetPitch) > LOOK_CENTER_EPS ||
      Math.abs(this.yaw) > LOOK_CENTER_EPS ||
      Math.abs(this.pitch) > LOOK_CENTER_EPS
    );
  }

  /** Turn the wanted look by (dYaw, dPitch) rad, kept inside the explorer limits. */
  panBy(dYaw: number, dPitch: number): void {
    if (!this.engaged) return;
    this.targetYaw = clamp(this.targetYaw + dYaw, -LOOK_YAW_LIMIT, LOOK_YAW_LIMIT);
    this.targetPitch = clamp(this.targetPitch + dPitch, LOOK_PITCH_MIN, LOOK_PITCH_MAX);
  }

  /**
   * A drag of (dx, dy) px. "Grab the view": dragging right pulls the scene right, so the camera
   * looks left; dragging down pulls the scene down, so the camera looks up.
   */
  panDrag(dxPx: number, dyPx: number): void {
    const k = LOOK_DRAG_RAD_PER_PX * lookSensitivity(this.current);
    this.panBy(-dxPx * k, dyPx * k);
  }

  /** Held arrow / WASD look; 0 releases. */
  setLookHold(yaw: number, pitch: number): void {
    this.holdYaw = clamp(yaw, -1, 1);
    this.holdPitch = clamp(pitch, -1, 1);
  }

  clearLookHold(): void {
    this.holdYaw = 0;
    this.holdPitch = 0;
  }

  /** C / the centre button: look back down the aim line while staying zoomed in. */
  recenterLook(): void {
    this.targetYaw = 0;
    this.targetPitch = 0;
  }

  private updateLook(d: number): void {
    if (this.engaged && (this.holdYaw !== 0 || this.holdPitch !== 0)) {
      const k = LOOK_KEY_RAD_PER_S * lookSensitivity(this.current) * d;
      this.panBy(this.holdYaw * k, this.holdPitch * k);
    }
    if (!this.engaged) {
      // put away: glide back to the player's true aim line
      this.targetYaw = 0;
      this.targetPitch = 0;
      this.clearLookHold();
    }
    const a = 1 - Math.exp(-LOOK_EASE * d);
    this.yaw += (this.targetYaw - this.yaw) * a;
    this.pitch += (this.targetPitch - this.pitch) * a;
    if (Math.abs(this.targetYaw - this.yaw) < 2e-4) this.yaw = this.targetYaw;
    if (Math.abs(this.targetPitch - this.pitch) < 2e-4) this.pitch = this.targetPitch;
  }

  get target(): number {
    return zoomAtStep(this.step);
  }

  /** The camera is up (chosen, or still gliding back after being put away). */
  get active(): boolean {
    return this.step > 0 || this.current > 1.002;
  }

  /** The camera is up or on its way up. */
  get engaged(): boolean {
    return this.step > 0;
  }

  /** "+" : bring the camera up / zoom in one step. Returns true when the step changed. */
  zoomIn(): boolean {
    if (this.step >= MAX_ZOOM_STEP) return false;
    this.step += 1;
    return true;
  }

  /** "-" : zoom out one step; from the first step the camera is put away. */
  zoomOut(): boolean {
    if (this.step <= 0) return false;
    this.step -= 1;
    if (this.step === 0) this.recenterLook();
    return true;
  }

  /** Esc, a shot, a new hole, a new view: put the camera away (it glides back smoothly). */
  reset(): boolean {
    this.recenterLook();
    this.clearLookHold();
    if (this.step === 0) return false;
    this.step = 0;
    return true;
  }

  /** Put away at once, with no glide (leaving the course). */
  snap(): void {
    this.step = 0;
    this.current = 1;
    this.velocity = 0;
    this.targetYaw = this.targetPitch = this.yaw = this.pitch = 0;
    this.clearLookHold();
  }

  /** Advance the critically damped easing by dt seconds. */
  update(dt: number): number {
    const target = this.target;
    const d = Math.max(0, Math.min(0.1, dt));
    this.updateLook(d);
    const w = ZOOM_OMEGA;
    const x = this.current - target;
    const temp = (this.velocity + w * x) * d;
    const e = Math.exp(-w * d);
    this.current = target + (x + temp) * e;
    this.velocity = (this.velocity - w * temp) * e;
    if (Math.abs(this.current - target) < 0.0015 && Math.abs(this.velocity) < 0.02) {
      this.current = target;
      this.velocity = 0;
    }
    if (this.current < 1) this.current = 1;
    return this.current;
  }
}

/**
 * Vertical field of view (deg) for a zoom factor: narrowed so that the picture is magnified by
 * the zoom factor, down to MAX_ZOOM_FOV_DEG. The rest of the magnification comes from the glide.
 */
export function zoomFovDeg(baseFovDeg: number, zoom: number): number {
  if (zoom <= 1) return baseFovDeg;
  const t = Math.min(1, (zoom - 1) / (ZOOM_STEPS[MAX_ZOOM_STEP] - 1));
  const floor = Math.min(baseFovDeg, MAX_ZOOM_FOV_DEG);
  // eased so the first step already reads as a telephoto lens and the last steps still differ
  return baseFovDeg + (floor - baseFovDeg) * Math.pow(t, 0.8);
}

/** How far the eye glides forward toward the target (m) for a zoom factor and a target distM away. */
export function scoutForwardM(zoom: number, distM: number, putting = false): number {
  if (zoom <= 1 || !(distM > 0)) return 0;
  const t = Math.min(1, (zoom - 1) / (ZOOM_STEPS[MAX_ZOOM_STEP] - 1));
  const reach = Math.min(putting ? 12 : SCOUT_MAX_FORWARD_M, distM * SCOUT_MAX_SHARE);
  // smooth start: the first step glides only a little
  return reach * t * t * (3 - 2 * t);
}

/** How far the eye rises (m) for a zoom factor. */
export function scoutRiseM(zoom: number, putting = false): number {
  if (zoom <= 1) return 0;
  const t = Math.min(1, (zoom - 1) / (ZOOM_STEPS[MAX_ZOOM_STEP] - 1));
  return (putting ? 1.2 : SCOUT_RISE_M) * t;
}

/** "1.8×", "3.0×" ... for the HUD pill. */
export function formatZoom(zoom: number): string {
  return zoom.toFixed(1) + "\u00d7";
}

