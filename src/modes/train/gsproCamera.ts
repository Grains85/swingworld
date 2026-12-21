import * as THREE from "three";

export type GsproCameraConfig = {
  /** Camera offset behind the tee ball when waiting to hit. */
  teeOffset: THREE.Vector3;
  /** Look-at offset from the tee ball when waiting to hit. */
  teeLookOffset: THREE.Vector3;
  /** Base field of view at tee (degrees). */
  baseFov?: number;
  /** Tighter telephoto FOV during tee-hold watch (degrees). */
  zoomFov?: number;
  /** Wider dramatic FOV at catch-up & impact (degrees). */
  impactFov?: number;
  /** Minimum tee hold time in seconds for normal shots. */
  minHoldTime?: number;
  /** Maximum tee hold time in seconds before camera launches forward. */
  maxHoldTime?: number;
  /** Fraction of shot duration spent planted at the tee watching launch. */
  holdFraction?: number;
  /** Chase distance behind the ball on catch-up. */
  chaseBack?: number;
  /** Chase height above the ball on catch-up. */
  chaseUp?: number;
  /** Lateral three-quarter offset on catch-up & impact. */
  chaseSide?: number;
  /** Minimum camera height above ground. */
  minY?: number;
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * GSPro-style cinematic golf camera:
 * 1. Tee Hold: stays planted at the tee box as the ball rockets away, panning
 *    to track the luminous tracer while gently zooming the lens in.
 * 2. Smooth Catch-Up: eases smoothly forward along a three-quarter chase arc
 *    to catch up to the descending ball before impact.
 * 3. Impact Showcase: frames the impact & debris from a crisp three-quarter
 *    angle with a subtle damped punch, then glides smoothly back to tee.
 */
export class GsproCamera {
  private readonly cfg: Required<GsproCameraConfig>;
  private readonly teeCamPos = new THREE.Vector3();
  private readonly teeOrigin = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly chasePos = new THREE.Vector3();
  private readonly shakeOffset = new THREE.Vector3();
  private readonly vertical = new THREE.Vector3(0, 1, 0);

  private heading = 0;
  private curveSign = 1;
  private holdFraction = 0.34;
  private shakeTimer = 0;
  private shakeDuration = 0.32;
  private shakeStrength = 0.22;
  private initialized = false;

  constructor(config: GsproCameraConfig) {
    this.cfg = {
      teeOffset: config.teeOffset.clone(),
      teeLookOffset: config.teeLookOffset.clone(),
      baseFov: config.baseFov ?? 56,
      zoomFov: config.zoomFov ?? 40,
      impactFov: config.impactFov ?? 50,
      minHoldTime: config.minHoldTime ?? 0.55,
      maxHoldTime: config.maxHoldTime ?? 1.05,
      holdFraction: config.holdFraction ?? 0.34,
      chaseBack: config.chaseBack ?? 9.5,
      chaseUp: config.chaseUp ?? 3.1,
      chaseSide: config.chaseSide ?? 2.6,
      minY: config.minY ?? 2.1,
    };
  }

  snapToTee(camera: THREE.PerspectiveCamera, ballPos: THREE.Vector3): void {
    this.teeOrigin.copy(ballPos);
    this.teeCamPos.copy(ballPos).add(this.cfg.teeOffset);
    this.focus.copy(ballPos).add(this.cfg.teeLookOffset);
    camera.position.copy(this.teeCamPos);
    this.setFov(camera, this.cfg.baseFov);
    camera.lookAt(this.focus);
    this.heading = 0;
    this.shakeTimer = 0;
    this.initialized = true;
  }

  beginShot(
    camera: THREE.PerspectiveCamera,
    ballPos: THREE.Vector3,
    path: readonly THREE.Vector3[],
    duration: number,
    initialHeading = 0,
  ): void {
    this.teeOrigin.copy(ballPos);
    // Anchor the tee-watch vantage where the player is standing behind the tee.
    this.teeCamPos.copy(ballPos).add(this.cfg.teeOffset);
    if (!this.initialized) {
      camera.position.copy(this.teeCamPos);
      this.focus.copy(ballPos).add(this.cfg.teeLookOffset);
      this.initialized = true;
    }
    this.heading = initialHeading;
    const end = path.length > 0 ? path[path.length - 1] : ballPos;
    const lateral = end.x - ballPos.x;
    // Offset camera slightly opposite to the lateral curve so the full tracer arc is visible.
    this.curveSign = lateral >= 0 ? -1 : 1;

    const safeDur = Math.max(0.4, duration);
    const holdTime = THREE.MathUtils.clamp(
      safeDur * this.cfg.holdFraction,
      Math.min(this.cfg.minHoldTime, safeDur * 0.42),
      Math.min(this.cfg.maxHoldTime, safeDur * 0.46),
    );
    this.holdFraction = THREE.MathUtils.clamp(holdTime / safeDur, 0.2, 0.46);
    this.shakeTimer = 0;
  }

  triggerImpact(strength = 0.24, duration = 0.32): void {
    this.shakeStrength = strength;
    this.shakeDuration = Math.max(0.08, duration);
    this.shakeTimer = this.shakeDuration;
  }

  /** Smoothly frame the tee during travel / wait / ready. */
  updateTee(
    camera: THREE.PerspectiveCamera,
    ballPos: THREE.Vector3,
    dt: number,
    traveling = false,
  ): void {
    this.desiredPos.copy(ballPos).add(this.cfg.teeOffset);
    if (traveling) {
      this.desiredPos.y += 0.55;
      this.desiredPos.z += 1.4;
    }
    this.desiredLook.copy(ballPos).add(this.cfg.teeLookOffset);

    if (!this.initialized) {
      this.snapToTee(camera, ballPos);
      return;
    }

    const posBlend = 1 - Math.exp(-dt * (traveling ? 5.5 : 7.5));
    const lookBlend = 1 - Math.exp(-dt * 8.5);
    camera.position.lerp(this.desiredPos, posBlend);
    this.focus.lerp(this.desiredLook, lookBlend);
    this.setFov(
      camera,
      THREE.MathUtils.lerp(camera.fov, this.cfg.baseFov, 1 - Math.exp(-dt * 5.5)),
    );
    camera.lookAt(this.focus);
  }

  /**
   * GSPro flight update:
   * - progress in [0, 1] across the shot
   * - path & cursor provide forward tangent for smooth chase framing
   */
  updateFlight(
    camera: THREE.PerspectiveCamera,
    ballPos: THREE.Vector3,
    path: readonly THREE.Vector3[],
    cursor: number,
    progress: number,
    dt: number,
  ): void {
    const p = THREE.MathUtils.clamp(progress, 0, 1);

    // Track local trajectory tangent smoothly.
    if (path.length >= 2) {
      const ahead = path[Math.min(cursor + 4, path.length - 1)];
      const behind = path[Math.max(0, cursor - 4)];
      const dz = behind.z - ahead.z;
      const dx = ahead.x - behind.x;
      if (dx * dx + dz * dz > 0.0001) {
        const tangent = Math.atan2(dx, dz);
        this.heading += (tangent - this.heading) * (1 - Math.exp(-6 * dt));
      }
    }

    // Phase 1: Tee Hold (0 -> holdFraction)
    const holdT = smoothstep(0, this.holdFraction, p);

    // Phase 2: Smooth Catch-Up (holdFraction -> 1)
    const catchRaw = THREE.MathUtils.clamp(
      (p - this.holdFraction) / Math.max(0.01, 1 - this.holdFraction),
      0,
      1,
    );
    // Ease-in-out catch-up so camera accelerates gracefully out of tee and arrives right before impact.
    const catchMix = smoothstep(0, 0.92, catchRaw);

    // Compute three-quarter chase vantage near the ball.
    const backDist = THREE.MathUtils.lerp(this.cfg.chaseBack * 1.25, this.cfg.chaseBack * 0.88, catchMix);
    const sideOffset = this.curveSign * THREE.MathUtils.lerp(this.cfg.chaseSide * 0.45, this.cfg.chaseSide, catchMix);
    const upOffset = THREE.MathUtils.lerp(this.cfg.chaseUp + 1.0, this.cfg.chaseUp, catchMix);

    this.chasePos.set(sideOffset, 0, backDist);
    this.chasePos.applyAxisAngle(this.vertical, -this.heading);
    this.chasePos.add(ballPos);
    this.chasePos.y = Math.max(this.cfg.minY, ballPos.y + upOffset);

    // Blend smoothly from planted tee vantage to the catch-up chase arc.
    this.desiredPos.lerpVectors(this.teeCamPos, this.chasePos, catchMix);
    // Add a subtle arc lift during the middle of catch-up so the swoop feels heroic.
    this.desiredPos.y += Math.sin(catchMix * Math.PI) * 1.85;
    this.desiredPos.y = Math.max(this.cfg.minY, this.desiredPos.y);

    // Look target tracks the ball tightly during tee-hold, then leads slightly into the swarm.
    const leadDist = THREE.MathUtils.lerp(1.5, 4.8, catchMix);
    this.desiredLook.set(
      ballPos.x + Math.sin(this.heading) * leadDist,
      Math.max(0.9, ballPos.y + THREE.MathUtils.lerp(0.35, 0.95, catchMix)),
      ballPos.z - Math.cos(this.heading) * leadDist,
    );

    // FOV: tighten during tee-hold (telephoto watch), then open gently on catch-up for wide impact framing.
    const zoomInFov = THREE.MathUtils.lerp(this.cfg.baseFov, this.cfg.zoomFov, holdT);
    const targetFov = THREE.MathUtils.lerp(zoomInFov, this.cfg.impactFov, catchMix);

    const posRate = THREE.MathUtils.lerp(14, 7.5, catchMix);
    camera.position.lerp(this.desiredPos, 1 - Math.exp(-dt * posRate));
    this.focus.lerp(this.desiredLook, 1 - Math.exp(-dt * 10));
    this.setFov(
      camera,
      THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 6.5)),
    );
    camera.lookAt(this.focus);
  }

  /**
   * Phase 3: Dramatic Impact & Effect Showcase during resolve / results.
   * pullback in [0, 1] gently elevates and widens to show the full wake of knocked robots.
   */
  updateResolve(
    camera: THREE.PerspectiveCamera,
    ballPos: THREE.Vector3,
    pullback: number,
    dt: number,
  ): void {
    const pb = THREE.MathUtils.clamp(pullback, 0, 1);
    const easedPb = smoothstep(0, 1, pb);

    const backDist = this.cfg.chaseBack * 0.92 + easedPb * 14.5;
    const sideOffset = this.curveSign * (this.cfg.chaseSide * 1.15 + easedPb * 2.2);
    const upOffset = this.cfg.chaseUp + 1.2 + easedPb * 9.5;

    this.desiredPos.set(sideOffset, 0, backDist);
    this.desiredPos.applyAxisAngle(this.vertical, -this.heading);
    this.desiredPos.add(ballPos);
    this.desiredPos.y = Math.max(this.cfg.minY + 1, ballPos.y + upOffset);
    // Gently drift slightly back toward tee so the full glowing tracer stays in frame.
    this.desiredPos.lerp(this.teeOrigin, easedPb * 0.14);

    this.desiredLook.copy(ballPos);
    this.desiredLook.y = Math.max(1.1, ballPos.y + 1.15);
    this.desiredLook.lerp(this.teeOrigin, easedPb * 0.2);

    const blend = 1 - Math.exp(-dt * 5.2);
    camera.position.lerp(this.desiredPos, blend);
    this.focus.lerp(this.desiredLook, blend);

    // Apply brief damped impact micro-shake on the final burst.
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer / this.shakeDuration;
      const amp = this.shakeStrength * decay * decay;
      const phase = this.shakeTimer * 48;
      this.shakeOffset.set(
        Math.sin(phase * 1.3) * amp,
        Math.cos(phase * 1.7) * amp * 0.75,
        0,
      );
      camera.position.add(this.shakeOffset);
    }

    const targetFov = THREE.MathUtils.lerp(this.cfg.impactFov, this.cfg.baseFov - 1, easedPb);
    this.setFov(
      camera,
      THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 4.5)),
    );
    camera.lookAt(this.focus);
  }

  private setFov(camera: THREE.PerspectiveCamera, fov: number): void {
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
}

