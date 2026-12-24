// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** Several symbols lined up by their edges or centres, or spread evenly, as seen on the plan (x to the right, z down). */
import { halfExtent, round, type FloorRect } from './geometry.js';

export type Arrangement = 'left' | 'center-x' | 'right' | 'top' | 'center-z' | 'bottom' | 'spread-x' | 'spread-z';

export interface PlacedRect {
  id: string;
  rect: FloorRect;
}

/** Symbols an arrangement needs. */
export const arrangementMin = (a: Arrangement): number => (a.startsWith('spread') ? 3 : 2);

/** The new centre of each symbol; empty when there are not enough of them. */
export function arrange(items: readonly PlacedRect[], how: Arrangement): Map<string, { x: number; z: number }> {
  const out = new Map<string, { x: number; z: number }>();
  if (items.length < arrangementMin(how)) return out;
  const axis: 'x' | 'z' = how === 'left' || how === 'right' || how.endsWith('-x') ? 'x' : 'z';
  const spans = items.map(({ id, rect }) => ({ id, rect, c: rect[axis], half: halfExtent(rect)[axis] }));
  const low = Math.min(...spans.map((s) => s.c - s.half));
  const high = Math.max(...spans.map((s) => s.c + s.half));
  const set = (s: (typeof spans)[number], c: number): void => {
    out.set(s.id, { x: s.rect.x, z: s.rect.z, [axis]: round(c) });
  };
  if (how.startsWith('spread')) {
    // The same gap between neighbours, the two ends in place.
    spans.sort((a, b) => a.c - b.c);
    const gap = (high - low - spans.reduce((sum, s) => sum + 2 * s.half, 0)) / (spans.length - 1);
    let at = low;
    for (const s of spans) {
      set(s, at + s.half);
      at += 2 * s.half + gap;
    }
    return out;
  }
  for (const s of spans) {
    if (how === 'left' || how === 'top') set(s, low + s.half);
    else if (how === 'right' || how === 'bottom') set(s, high - s.half);
    else set(s, (low + high) / 2);
  }
  return out;
}
