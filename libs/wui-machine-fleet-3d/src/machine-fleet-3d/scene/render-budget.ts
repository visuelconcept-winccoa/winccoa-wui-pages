// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * What a frame of the 3D view spends its time on, kept small for an atelier of hundreds of machines:
 *
 * - **static matrices** — a machine stands still: its nodes' matrices are composed once, where it is
 *   placed (`freezeMatrices`), not at every frame; what moves it afterwards (a drag, a tilt, the run
 *   animation) composes the matrix of the node it moved (`Object3D.updateMatrix`);
 * - **animation budget** — only the `max` nearest machines in view play their run animation at a
 *   frame (`nearestFirst`); the others hold their pose, their state light still shows the state.
 */
import type { Object3D } from 'three';

/** Compose the matrices of `root` and its descendants once, and stop composing them at every frame. */
export function freezeMatrices(root: Object3D): void {
  root.traverse((obj) => {
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
  });
}

export interface Candidate<T> {
  item: T;
  /** Squared distance to the camera. */
  distSq: number;
}

/** The items of the `max` nearest candidates, nearest first when they are more than `max`. */
export function nearestFirst<T>(candidates: Candidate<T>[], max: number): T[] {
  if (candidates.length > max) {
    candidates.sort((a, b) => a.distSq - b.distSq);
    candidates.length = max;
  }
  return candidates.map((c) => c.item);
}
