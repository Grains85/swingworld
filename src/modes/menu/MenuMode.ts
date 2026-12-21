import * as THREE from "three";
import type { GameMode } from "../types";

export class MenuMode implements GameMode {
  readonly id = "menu" as const;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7ec8f0);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 20);
    this.camera.position.set(0, 0, 4);
  }

  start(): void {}

  gates(): { ready: boolean; shot: boolean } {
    return { ready: true, shot: true };
  }

  onBallReady(): void {}
  onImpact(): void {}
  onShot(): void {}

  update(): void {}

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  restart(): void {}

  dispose(): void {}
}
