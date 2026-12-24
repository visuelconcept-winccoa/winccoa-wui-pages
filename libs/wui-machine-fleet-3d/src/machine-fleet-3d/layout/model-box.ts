// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The box of a model that counts: the one clicked, and the one laid out on the floor — a door that opens, a pipe or a
 * ladder of the model outside it. The atelier's own for the model (`Atelier.modelBoxes`), else the `mf-footprint`
 * object of the GLB, else the whole model. In the model as built (metres, centred on the floor, front +Z), before a
 * symbol scales or turns it. The scene measures; this decides, checks what is typed and keeps the atelier's.
 */
import type { ModelBox, ModelBoxes } from '../types.js';
import type { NativeSize } from './footprint.js';

/** A model's box as the scene uses it: on the floor (footprint.ts), and its bottom and height. */
export interface ModelBounds extends NativeSize {
  y: number;
  h: number;
}

/** Where a model's box comes from: the whole model, its `mf-footprint` object, or the atelier. */
export type ModelBoxSource = 'model' | 'glb' | 'atelier';

/** Name of the object of a GLB whose box is the model's: hidden, never drawn. */
export const FOOTPRINT_NODE = 'mf-footprint';

export const BOX_MIN = 0.1;
export const BOX_MAX = 100;

const cm = (v: number): number => Math.round(v * 100) / 100;

/** The bounds of a box set for a model. */
export function boundsOf(box: ModelBox): ModelBounds {
  return { w: box.w, d: box.d, h: box.h, cx: box.x ?? 0, cz: box.z ?? 0, y: box.y ?? 0 };
}

/** The box of bounds, to the centimetre; an offset of 0 left out. */
export function boxOf(b: ModelBounds): ModelBox {
  const box: ModelBox = { w: cm(b.w), d: cm(b.d), h: cm(b.h) };
  if (cm(b.cx) !== 0) box.x = cm(b.cx);
  if (cm(b.cz) !== 0) box.z = cm(b.cz);
  if (cm(b.y) !== 0) box.y = cm(b.y);
  return box;
}

/** A box typed or read, within the bounds and to the centimetre; null when it is not one. */
export function ownModelBox(box: Partial<ModelBox> | null | undefined): ModelBox | null {
  if (!box) return null;
  const { w, d, h } = box;
  const size = [w, d, h].map(Number);
  if (!size.every((v) => Number.isFinite(v) && v > 0)) return null;
  const offsets = [box.x, box.z, box.y].map((v) => (v == null ? 0 : Number(v)));
  if (!offsets.every((v) => Number.isFinite(v) && Math.abs(v) <= BOX_MAX)) return null;
  const [bw, bd, bh] = size.map((v) => Math.min(BOX_MAX, Math.max(BOX_MIN, v)));
  return boxOf({ w: bw, d: bd, h: bh, cx: offsets[0], cz: offsets[1], y: offsets[2] });
}

/** The atelier's boxes as read from its datapoint: those that are not boxes left out. */
export function readModelBoxes(raw: unknown): ModelBoxes {
  if (!raw || typeof raw !== 'object') return {};
  const boxes: ModelBoxes = {};
  for (const [ref, value] of Object.entries(raw as Record<string, unknown>)) {
    const box = ownModelBox(value as Partial<ModelBox>);
    if (ref && box) boxes[ref] = box;
  }
  return boxes;
}

/** The atelier's boxes with a model's set (`box`) or given back to the model (`null`). */
export function withModelBox(all: ModelBoxes, ref: string, box: ModelBox | null): ModelBoxes {
  const next = { ...all };
  if (box) next[ref] = box;
  else delete next[ref];
  return next;
}

/** The bounds a model is laid out and clicked by, and where they come from. */
export function chosenBounds(own: ModelBox | undefined, glb: ModelBounds | null, model: ModelBounds): { bounds: ModelBounds; source: ModelBoxSource } {
  if (own) return { bounds: boundsOf(own), source: 'atelier' };
  if (glb) return { bounds: glb, source: 'glb' };
  return { bounds: model, source: 'model' };
}
