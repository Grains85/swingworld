import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

export type HorseAssets = {
  sol: GLTF;
};

export async function loadHorseAssets(progress?: (event: ProgressEvent) => void): Promise<HorseAssets> {
  const loader = new GLTFLoader();
  const sol=await loader.loadAsync("/models/sol.glb", progress);
  prepareHorse(sol.scene);
  return {sol};
}

function prepareHorse(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const std = material as THREE.MeshStandardMaterial;
      if (std.isMeshStandardMaterial && !std.name.startsWith("Sol_")) {
        std.roughness = 0.72;
        std.metalness = 0.02;
      }
    }
  });
}

export function findClip(clips: THREE.AnimationClip[], name: string): THREE.AnimationClip | undefined {
  return (
    clips.find((clip) => clip.name === name) ??
    clips.find((clip) => clip.name.endsWith(`|${name}`)) ??
    clips.find((clip) => clip.name.endsWith(name))
  );
}
