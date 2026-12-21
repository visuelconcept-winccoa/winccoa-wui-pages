// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Building kit made in Blender (optional): the steel frame's parts — post, base plate, lattice
 * truss segment, purlin, gutter — and the ribbed cladding's relief and occlusion, baked in Cycles.
 * The building builder lays the parts out as instances (`building-frame.ts`), sized to the
 * building; without the kit it builds the procedural frame and cladding.
 *
 * Never part of the npm package: the files are served by the web server, beside the page's other
 * assets (`BUILDING_KIT_BASE`), like the machines' models. A site without them loads nothing more
 * than one failed request per view and keeps the procedural building.
 * How to make them: docs/wui-machine-fleet-3d/BLENDER-MODELS.md § 7.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  RepeatWrapping,
  TextureLoader,
  type Texture
} from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SHARED_KEY } from './dispose.js';

/** Where the web server serves the kit's files (`frame.glb`, `clad-normal.png`, `clad-ao.png`). */
export const BUILDING_KIT_BASE = '/data/dashboard-wc/machine-fleet-3d/building';

/** The frame's parts, by mesh name in `frame.glb` (Blender's `.001` suffixes ignored). */
export const KIT_PARTS = ['mf-post', 'mf-plate', 'mf-truss', 'mf-purlin', 'mf-gutter'] as const;
export type KitPart = (typeof KIT_PARTS)[number];

export interface BuildingKit {
  parts: Record<KitPart, BufferGeometry>;
  /** Ribbed cladding, one 1 m tile (4 ribs): relief (normal map) and occlusion (AO map). */
  cladNormal: Texture;
  cladAo: Texture;
}

/** A mesh name as three gives it from Blender's: `mf-post.001` arrives as `mf-post001`. */
export function partName(name: string): string {
  return name.replace(/\.?\d{3}$/, '');
}

/**
 * Plain float geometry from a (quantised) glTF mesh, its node's transform applied — the
 * quantisation's scale and offset included — so the parts can be instanced as they are.
 */
export function flatten(mesh: Mesh): BufferGeometry {
  const geo = new BufferGeometry();
  for (const key of ['position', 'normal'] as const) {
    const src = mesh.geometry.getAttribute(key);
    if (!src) continue;
    const out = new Float32Array(src.count * 3);
    for (let i = 0; i < src.count; i++) {
      out[i * 3] = src.getX(i);
      out[i * 3 + 1] = src.getY(i);
      out[i * 3 + 2] = src.getZ(i);
    }
    geo.setAttribute(key, new BufferAttribute(out, 3));
  }
  const index = mesh.geometry.getIndex();
  if (index) geo.setIndex(Array.from(index.array as ArrayLike<number>));
  geo.applyMatrix4(mesh.matrixWorld);
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

async function cladTexture(url: string): Promise<Texture> {
  const tex = await new TextureLoader().loadAsync(url);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  tex.userData[SHARED_KEY] = true;
  return tex;
}

/** The kit at `base`, or null when any of its files is missing or unreadable. */
export async function loadBuildingKit(base: string, loader: GLTFLoader): Promise<BuildingKit | null> {
  try {
    const [gltf, cladNormal, cladAo] = await Promise.all([
      loader.loadAsync(`${base}/frame.glb`),
      cladTexture(`${base}/clad-normal.png`),
      cladTexture(`${base}/clad-ao.png`)
    ]);
    gltf.scene.updateMatrixWorld(true);
    const found = new Map<string, BufferGeometry>();
    gltf.scene.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      const name = partName(obj.name);
      if (!found.has(name)) found.set(name, flatten(obj));
      // Only the shapes are kept: the builder gives the parts the building's own materials.
      obj.geometry.dispose();
      for (const mat of [obj.material].flat()) mat.dispose();
    });
    if (KIT_PARTS.some((p) => !found.has(p))) {
      for (const geo of found.values()) geo.dispose();
      cladNormal.dispose();
      cladAo.dispose();
      return null;
    }
    const parts = Object.fromEntries(KIT_PARTS.map((p) => [p, found.get(p)])) as Record<KitPart, BufferGeometry>;
    for (const geo of Object.values(parts)) geo.userData[SHARED_KEY] = true;
    return { parts, cladNormal, cladAo };
  } catch {
    return null;
  }
}

/** Free the kit (the view is closing). */
export function disposeBuildingKit(kit: BuildingKit): void {
  for (const geo of Object.values(kit.parts)) geo.dispose();
  kit.cladNormal.dispose();
  kit.cladAo.dispose();
}
