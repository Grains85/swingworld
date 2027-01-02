import type { RobotEffect } from "./robotEffect";

// A reward, never a replay or a substitute for the live impact.
// Even perfect aim gives at most 5.5% of all stations before cooldown.
export function qualifiesForHighlight(effect: RobotEffect, hits: number, roll: number) {
  switch (effect) {
    case "rainbow":
    case "normal": return false;
    case "bomb": return hits >= 180 && roll < .15;
    case "vortex": return hits >= 650 && roll < .50;
    case "tnt": return hits >= 3000 && roll < .50;
  }
}

export class RobotHighlight {
  private clip?: HTMLVideoElement;
  private effect?: RobotEffect;
  private skip = 0;

  // Prepare only the current special ball. An existing highlight can
  // finish over the train journey, never over the player's next aim.
  prepare(effect: RobotEffect) {
    if (this.skip > 0) { this.skip--; return; }
    this.clear();
    if (effect === "rainbow" || effect === "normal" || typeof HTMLVideoElement === "undefined" ||
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const video = document.createElement("video");
    if (!video.canPlayType("video/mp4")) return;
    video.className = "robot-highlight";
    video.setAttribute("aria-hidden", "true");
    video.muted = video.playsInline = true;
    video.preload = "auto";
    video.disablePictureInPicture = true;
    video.onended = video.onerror = () => { if (this.clip === video) this.clear(); };
    this.effect = effect;
    this.clip = video;
    video.src = "/assets/robot-highlights/" + effect + ".mp4";
  }

  reward(effect: RobotEffect, hits: number) {
    const video = this.clip;
    if (!video) return;
    const view = document.getElementById("view");
    if (!view || effect !== this.effect || video.readyState < 3 ||
        !qualifiesForHighlight(effect, hits, Math.random())) return;
    view.after(video);
    video.play().then(() => {
      if (this.clip !== video) return;
      this.skip = 5;
      video.classList.add("playing");
    }).catch(() => { if (this.clip === video) this.clear(); });
  }

  beforeAim() {
    if (this.clip?.isConnected) this.clear();
  }

  clear() {
    const video = this.clip;
    if (!video) return;
    this.clip = undefined;
    video.onended = video.onerror = null;
    video.pause();
    video.remove();
    video.removeAttribute("src");
    video.load();
  }
}
