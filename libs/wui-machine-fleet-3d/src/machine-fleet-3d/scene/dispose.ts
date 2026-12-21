// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Three.js disposal helpers. Three does not free GPU resources automatically —
 * a leaked WebGLRenderer / undisposed geometry melts VRAM on every navigation.
 */
import { type BufferGeometry, InstancedMesh, Mesh, type Material, type Object3D, type Texture } from 'three';
import { FADE_DEPTH_KEY } from './building-fade.js';

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap'
] as const;

/**
 * Marks (in `userData`) a geometry or material that belongs to a shared model (`model-cache.ts`):
 * the cache disposes it, never a scene that shows one instance of the model.
 */
export const SHARED_KEY = 'mfShared';

const isShared = (thing: { userData: Record<string, unknown> }): boolean => Boolean(thing.userData[SHARED_KEY]);

function disposeMaterial(material: Material): void {
  if (isShared(material)) return;
  const record = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    const tex = record[key] as Texture | undefined;
    // A shared texture (the building kit's cladding) is freed by its owner.
    if (tex && !isShared(tex)) tex.dispose();
  }
  // The depth material of a faded building material (building-fade.ts).
  const depth = material.userData[FADE_DEPTH_KEY] as Material | undefined;
  depth?.dispose();
  material.dispose();
}

/** Recursively dispose every geometry / material / texture under `root` (those of shared models excepted). */
export function disposeObject(root: Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof Mesh) {
      // An instanced mesh's own buffers (its instance matrices); its geometry may be shared.
      if (obj instanceof InstancedMesh) obj.dispose();
      const geometry = obj.geometry as BufferGeometry | undefined;
      if (geometry && !isShared(geometry)) geometry.dispose();
      const mat = obj.material as Material | Material[] | undefined;
      if (Array.isArray(mat)) for (const m of mat) disposeMaterial(m);
      else if (mat) disposeMaterial(mat);
    }
  });
  root.clear();
}
