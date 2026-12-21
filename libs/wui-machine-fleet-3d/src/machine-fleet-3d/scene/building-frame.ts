// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Steel frame of a shed-roof building from the Blender kit (`building-kit.ts`): each part —
 * post, base plate, lattice truss segment, purlin, gutter — is one InstancedMesh, so the whole
 * frame costs five draw calls whatever the building's size. The parts are modelled at a unit
 * size (a 1 m post, a 2 m truss segment, a 1 m purlin) and stretched here to the building.
 *
 * The lower part (posts, plates) goes with the building, the rest with the roof, so that hiding
 * or fading the roof takes the trusses with it.
 */
import { Group, InstancedMesh, Matrix4, type MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { BuildingConfig } from '../types.js';
import { FADE_DEPTH_KEY } from './building-fade.js';
import type { BuildingKit, KitPart } from './building-kit.js';

/** Height of the ridge above the eaves (as the procedural shed roof). */
export const SHED_RISE = 6;
/** Lattice truss: its chord below the roof plane; the tie 0.45 m above the eaves. */
const TRUSS_DROP = 0.28;
const TIE_RISE = 0.45;
/** Purlins: about every 2 m along a slope, just below the cladding. */
const PURLIN_STEP = 2;
const PURLIN_DROP = 0.26;
/** The gutters on the outer walls stand a little outside. */
const GUTTER_OUT = 0.18;

export type FramePlacements = Record<KitPart, Matrix4[]>;

const X_AXIS = new Vector3(1, 0, 0);

function place(list: Matrix4[], x: number, y: number, z: number, rx = 0, sx = 1, sy = 1, sz = 1): void {
  list.push(
    new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(X_AXIS, rx), new Vector3(sx, sy, sz))
  );
}

/** Where every part of the frame of a shed-roof building stands (one matrix per instance). */
// eslint-disable-next-line max-lines-per-function -- one loop per kind of part, in the order they are built
export function framePlacements(cfg: BuildingConfig): FramePlacements {
  const out: FramePlacements = { 'mf-post': [], 'mf-plate': [], 'mf-truss': [], 'mf-purlin': [], 'mf-gutter': [] };
  const H = cfg.height;
  const L = cfg.length;
  const bayW = cfg.width / cfg.bays;
  const peak = H + SHED_RISE;
  const colStep = cfg.colStep || 20;
  const perimeter = cfg.showPerimeterColumns !== false;

  const xs: number[] = [];
  for (let x = -L / 2; x <= L / 2 + 0.1; x += colStep) xs.push(x);
  for (const [xi, x] of xs.entries()) {
    const xEdge = xi === 0 || xi === xs.length - 1;
    for (let zi = 0; zi <= cfg.bays; zi++) {
      if (!perimeter && (xEdge || zi === 0 || zi === cfg.bays)) continue;
      const z = -cfg.width / 2 + zi * bayW;
      place(out['mf-post'], x, 0, z, 0, 1, H, 1);
      place(out['mf-plate'], x, 0, z);
    }
  }

  const trussStep = Math.max(colStep * 2, 8);
  const slopeL = Math.hypot(bayW / 2, peak - H);
  for (let bay = 0; bay < cfg.bays; bay++) {
    const z0 = -cfg.width / 2 + bay * bayW;
    const zC = z0 + bayW / 2;
    // Each slope, from its eaves (eZ) up to the ridge: a unit vector (dz, dy) and its angle.
    for (const eZ of [z0, z0 + bayW]) {
      const dz = (zC - eZ) / slopeL;
      const dy = (peak - H) / slopeL;
      const rx = Math.atan2(-dy, dz);
      const n = Math.max(1, Math.round(slopeL / 2));
      const seg = slopeL / n;
      for (let x = -L / 2; x <= L / 2 + 0.1; x += trussStep) {
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) * seg;
          place(out['mf-truss'], x, H - TRUSS_DROP + dy * t, eZ + dz * t, rx, 1, 1, seg / 2);
        }
      }
      const np = Math.max(2, Math.round(slopeL / PURLIN_STEP));
      for (let k = 1; k < np; k++) {
        const t = (k * slopeL) / np;
        place(out['mf-purlin'], 0, H - PURLIN_DROP + dy * t, eZ + dz * t, rx, L, 1, 1);
      }
    }
    // The tie: a horizontal lattice across the bay.
    const nb = Math.max(1, Math.round(bayW / 2));
    const sb = bayW / nb;
    for (let x = -L / 2; x <= L / 2 + 0.1; x += trussStep) {
      for (let i = 0; i < nb; i++) place(out['mf-truss'], x, H + TIE_RISE, z0 + (i + 0.5) * sb, 0, 1, 1, sb / 2);
    }
    place(out['mf-purlin'], 0, peak - PURLIN_DROP, zC, 0, L, 1, 1); // ridge
  }
  for (let j = 0; j <= cfg.bays; j++) {
    const z = -cfg.width / 2 + j * bayW;
    const outward = j === 0 ? -GUTTER_OUT : j === cfg.bays ? GUTTER_OUT : 0;
    place(out['mf-gutter'], 0, H - 0.05, z + outward, 0, L, 1, 1);
  }
  return out;
}

function instanced(kit: BuildingKit, part: KitPart, mat: MeshStandardMaterial, matrices: Matrix4[]): InstancedMesh {
  const mesh = new InstancedMesh(kit.parts[part], mat, matrices.length);
  mesh.name = part;
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // The faded parts cast no shadow (building-fade.ts).
  const depth = mat.userData[FADE_DEPTH_KEY];
  if (depth) mesh.customDepthMaterial = depth;
  return mesh;
}

/** The frame of a shed-roof building, as instances of the kit's parts, in the building's materials. */
export function buildFrame(
  kit: BuildingKit,
  cfg: BuildingConfig,
  mats: { steel: MeshStandardMaterial; frame: MeshStandardMaterial }
): { base: Group; roof: Group } {
  const at = framePlacements(cfg);
  const base = new Group();
  base.name = 'frame';
  const roof = new Group();
  roof.name = 'frame-roof';
  for (const [part, mat] of [['mf-post', mats.steel], ['mf-plate', mats.steel]] as const) {
    if (at[part].length) base.add(instanced(kit, part, mat, at[part]));
  }
  for (const [part, mat] of [['mf-truss', mats.frame], ['mf-purlin', mats.frame], ['mf-gutter', mats.steel]] as const) {
    if (at[part].length) roof.add(instanced(kit, part, mat, at[part]));
  }
  return { base, roof };
}
