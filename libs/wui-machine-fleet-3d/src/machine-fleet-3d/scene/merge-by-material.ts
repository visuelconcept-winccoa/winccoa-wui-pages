// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Merge a static group into one mesh per material: every mesh's geometry is put in world
 * coordinates, then the geometries sharing a material (and the same shadow flags) are merged.
 * A building of a few hundred boxes becomes a dozen draw calls. Only for parts that never move
 * on their own (the building); the source geometries are disposed, the materials kept.
 */
import { type BufferGeometry, Group, type Material, Mesh, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FADE_DEPTH_KEY } from './building-fade.js';

interface Bucket {
  material: Material;
  cast: boolean;
  receive: boolean;
  geometries: BufferGeometry[];
}

export function mergeByMaterial(source: Object3D, name = source.name): Group {
  source.updateMatrixWorld(true);
  const buckets = new Map<string, Bucket>();
  source.traverse((obj) => {
    if (!(obj instanceof Mesh) || Array.isArray(obj.material)) return;
    const material = obj.material as Material;
    const key = `${material.uuid}|${obj.castShadow}|${obj.receiveShadow}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material, cast: obj.castShadow, receive: obj.receiveShadow, geometries: [] };
      buckets.set(key, bucket);
    }
    bucket.geometries.push((obj.geometry as BufferGeometry).clone().applyMatrix4(obj.matrixWorld));
  });
  // The source geometries (shared between meshes: each once).
  const sources = new Set<BufferGeometry>();
  source.traverse((obj) => {
    if (obj instanceof Mesh) sources.add(obj.geometry as BufferGeometry);
  });

  const out = new Group();
  out.name = name;
  for (const bucket of buckets.values()) {
    const merged = mergeGeometries(bucket.geometries, false);
    for (const g of bucket.geometries) g.dispose();
    if (!merged) continue; // incompatible attributes: nothing sensible to draw
    const mesh = new Mesh(merged, bucket.material);
    mesh.castShadow = bucket.cast;
    mesh.receiveShadow = bucket.receive;
    const depth = bucket.material.userData[FADE_DEPTH_KEY] as Material | undefined;
    if (depth) mesh.customDepthMaterial = depth;
    out.add(mesh);
  }
  for (const g of sources) g.dispose();
  source.clear();
  return out;
}
