// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Shared GLB models: a model is fetched / decoded and parsed once per scene, whatever the number
 * of machines that show it; each machine gets a light clone (`model-instance.ts`) that shares the
 * model's geometries, materials and textures (marked {@link SHARED_KEY}, disposed here only).
 * Twenty presses of the same model are one model in memory, not twenty.
 *
 * Models are never bundled with the page: a reference is a `dp:` resource (imported through the
 * graphics catalogue, stored in `MachineFleet3D_Glb`) or a URL served by the WebUI web server
 * (see docs/wui-machine-fleet-3d/BLENDER-MODELS.md).
 */
import type { AnimationClip, BufferGeometry, Group, Material, Mesh, Texture } from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SHARED_KEY } from './dispose.js';

export interface LoadedModel {
  scene: Group;
  animations: AnimationClip[];
}

const TEXTURE_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap'] as const;

export class ModelCache {
  private readonly entries = new Map<string, Promise<LoadedModel | null>>();

  constructor(private readonly loader: GLTFLoader) {}

  /**
   * The model of reference `key`, loaded once. `resolve` turns the reference into a loadable URL
   * (called on the first request only); `null` when it resolves to nothing (resource deleted).
   * Rejects when the file cannot be parsed.
   */
  load(key: string, resolve: () => Promise<string | undefined>): Promise<LoadedModel | null> {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = resolve().then((url) => (url ? this.parse(url) : null));
      // A failed load is not kept: the next request tries again.
      void entry.catch(() => this.entries.delete(key));
      this.entries.set(key, entry);
    }
    return entry;
  }

  /** Forget (and free) a model whose file changed: the next request loads it again. */
  forget(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    void entry.then((model) => model && freeModel(model), () => undefined);
  }

  /** Forget (and free) the models no longer referenced. */
  keepOnly(keys: ReadonlySet<string>): void {
    for (const [key, entry] of this.entries) {
      if (keys.has(key)) continue;
      this.entries.delete(key);
      void entry.then((model) => model && freeModel(model), () => undefined);
    }
  }

  dispose(): void {
    this.keepOnly(new Set());
  }

  private parse(url: string): Promise<LoadedModel> {
    return new Promise((resolve, reject) => {
      const done = (gltf: { scene: Group; animations: AnimationClip[] }): void => {
        markShared(gltf.scene);
        resolve({ scene: gltf.scene, animations: gltf.animations });
      };
      if (url.startsWith('data:')) {
        // Decode the base64 payload and parse it directly — fetching a (possibly
        // huge / odd-mime) data: URL through the loader is unreliable.
        try {
          this.loader.parse(base64ToArrayBuffer(url.slice(url.indexOf(',') + 1)), '', done, reject);
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      } else {
        this.loader.load(url, done, undefined, reject);
      }
    });
  }
}

function eachMesh(root: Group, fn: (mesh: Mesh) => void): void {
  root.traverse((obj) => {
    if ((obj as Mesh).isMesh) fn(obj as Mesh);
  });
}

function materialsOf(mesh: Mesh): Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

function markShared(root: Group): void {
  eachMesh(root, (mesh) => {
    (mesh.geometry as BufferGeometry).userData[SHARED_KEY] = true;
    for (const m of materialsOf(mesh)) m.userData[SHARED_KEY] = true;
  });
}

function freeModel(model: LoadedModel): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  eachMesh(model.scene, (mesh) => {
    geometries.add(mesh.geometry as BufferGeometry);
    for (const m of materialsOf(mesh)) materials.add(m);
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) {
    const record = m as unknown as Record<string, Texture | undefined>;
    for (const key of TEXTURE_KEYS) record[key]?.dispose();
    m.dispose();
  }
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.codePointAt(i) ?? 0;
  return bytes.buffer;
}
