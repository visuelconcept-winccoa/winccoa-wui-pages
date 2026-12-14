// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** Bubbles that keep their place, and bubbles placed by hand that follow the zoom (winccoa-fra-msp-stma#436). */
import { describe, expect, it } from 'vitest';
import {
  LEADER_LEN,
  MAX_COVER,
  OFFSET_FACTOR_MAX,
  OFFSET_FACTOR_MIN,
  RETURN_FRAMES,
  SPOTS,
  coveredFraction,
  offsetFactor,
  offsetScale,
  placeAutoBubbles,
  spotRect,
  type AutoBubble,
  type Rect,
  type SpotMemory
} from './bubble-layout.js';

const W = 1200;
const H = 800;
const bubble = (id: string, ax: number, ay: number, w = 200, h = 50): AutoBubble => ({ id, ax, ay, w, h });
const spotOf = (b: AutoBubble, r: Rect): number => SPOTS.findIndex((_, k) => {
  const s = spotRect(b, k);
  return s.x === r.x && s.y === r.y;
});

describe('automatic bubbles (winccoa-fra-msp-stma#436)', () => {
  it('put a lone bubble right above its machine, without a leader, and remember its spot', () => {
    const memory = new Map<string, SpotMemory>();
    const out = placeAutoBubbles([bubble('A', 600, 400)], [], memory, W, H);
    expect(out.get('A')).toEqual({ r: { x: 500, y: 400 - LEADER_LEN - 50, w: 200, h: 50 }, moved: false });
    expect(memory.get('A')).toEqual({ spot: 0, freeFrames: 0 });
  });

  it('place a new crowded bubble on the first free spot, as before', () => {
    const memory = new Map<string, SpotMemory>();
    const a = bubble('A', 600, 400);
    const b = bubble('B', 620, 390);
    const out = placeAutoBubbles([a, b], [], memory, W, H);
    // A is the lowest on screen: first, right above; B moves to a free spot, away from its own.
    expect(out.get('A')?.moved).toBe(false);
    expect(out.get('B')?.moved).toBe(true);
    expect(coveredFraction(out.get('B')!.r, [out.get('A')!.r])).toBe(0);
    expect(memory.get('B')!.spot).toBeGreaterThan(0);
  });

  it('keep their spot when the view is resized or the camera moves a little (the order of the machines changing)', () => {
    const memory = new Map<string, SpotMemory>();
    const first = placeAutoBubbles([bubble('A', 600, 400), bubble('B', 620, 390)], [], memory, W, H);
    const spotB = memory.get('B')!.spot;
    expect(spotOf(bubble('B', 620, 390), first.get('B')!.r)).toBe(spotB);
    // Narrower view (panel opened): everything moves left and closer; B now lower on screen than A.
    const next = placeAutoBubbles([bubble('A', 450, 300), bubble('B', 466, 305)], [], memory, 900, 600);
    expect(memory.get('A')!.spot).toBe(0);
    expect(memory.get('B')!.spot).toBe(spotB);
    expect(next.get('A')?.moved).toBe(false);
  });

  it('accept a slight overlap rather than a jump, and move a bubble mostly hidden', () => {
    const memory = new Map<string, SpotMemory>([['B', { spot: 0, freeFrames: 0 }]]);
    // An obstacle covering a quarter of B's own spot: B stays.
    const own = spotRect(bubble('B', 600, 400), 0);
    const quarter: Rect = { x: own.x, y: own.y, w: own.w / 2, h: own.h / 2 };
    placeAutoBubbles([bubble('B', 600, 400)], [quarter], memory, W, H);
    expect(memory.get('B')!.spot).toBe(0);
    expect(0.25).toBeLessThanOrEqual(MAX_COVER);
    // Covering most of it: B looks for a free spot.
    const most: Rect = { x: own.x, y: own.y, w: own.w, h: own.h * 0.8 };
    const out = placeAutoBubbles([bubble('B', 600, 400)], [most], memory, W, H);
    expect(memory.get('B')!.spot).toBeGreaterThan(0);
    expect(coveredFraction(out.get('B')!.r, [most])).toBe(0);
  });

  it('keep a bubble growing with its data on its spot', () => {
    const memory = new Map<string, SpotMemory>();
    placeAutoBubbles([bubble('A', 600, 400), bubble('B', 620, 390)], [], memory, W, H);
    const spotB = memory.get('B')!.spot;
    placeAutoBubbles([bubble('A', 600, 400, 240, 70), bubble('B', 620, 390)], [], memory, W, H);
    expect(memory.get('A')!.spot).toBe(0);
    expect(memory.get('B')!.spot).toBe(spotB);
  });

  it('look again for a bubble pushed mostly out of the view', () => {
    const memory = new Map<string, SpotMemory>([['A', { spot: SPOTS.findIndex(([i, j]) => i === 4 && j === 0), freeFrames: 0 }]]);
    // Near the right edge, its far-right spot is mostly outside the view: back on a spot in the view.
    placeAutoBubbles([bubble('A', 1150, 400)], [], memory, W, H);
    expect(memory.get('A')!.spot).toBe(0);
  });

  it('go back to a cheaper spot only once it has stayed clearly free for a while (no back and forth)', () => {
    const higher = SPOTS.findIndex(([i, j]) => i === 0 && j === 1);
    const memory = new Map<string, SpotMemory>([['A', { spot: higher, freeFrames: 0 }]]);
    for (let n = 1; n < RETURN_FRAMES; n++) {
      placeAutoBubbles([bubble('A', 600, 400)], [], memory, W, H);
      expect(memory.get('A')).toEqual({ spot: higher, freeFrames: n });
    }
    placeAutoBubbles([bubble('A', 600, 400)], [], memory, W, H);
    expect(memory.get('A')).toEqual({ spot: 0, freeFrames: 0 });
  });

  it('restart the count when the cheaper spot is taken again', () => {
    const higher = SPOTS.findIndex(([i, j]) => i === 0 && j === 1);
    const memory = new Map<string, SpotMemory>([['A', { spot: higher, freeFrames: RETURN_FRAMES - 1 }]]);
    const own = spotRect(bubble('A', 600, 400), 0);
    // Something just under its own spot (a dot): not clearly free.
    placeAutoBubbles([bubble('A', 600, 400)], [{ x: own.x + 90, y: own.y + own.h + 4, w: 14, h: 14 }], memory, W, H);
    expect(memory.get('A')).toEqual({ spot: higher, freeFrames: 0 });
  });
});

describe('bubbles placed by hand follow the zoom (winccoa-fra-msp-stma#436)', () => {
  it('scale their offset with the scale they are shown at', () => {
    expect(offsetFactor(20, 20)).toBe(1);
    expect(offsetFactor(10, 20)).toBe(0.5);
    expect(offsetFactor(40, 20)).toBe(2);
  });

  it('within bounds, and unchanged without a usable scale', () => {
    expect(offsetFactor(1, 100)).toBe(OFFSET_FACTOR_MIN);
    expect(offsetFactor(1000, 10)).toBe(OFFSET_FACTOR_MAX);
    expect(offsetFactor(0, 20)).toBe(1);
    expect(offsetFactor(20, Number.NaN)).toBe(1);
  });

  it('keep a usable scale only, to the hundredth', () => {
    expect(offsetScale(12.3456)).toBe(12.35);
    expect(offsetScale(0)).toBeUndefined();
    expect(offsetScale(-1)).toBeUndefined();
    expect(offsetScale('12')).toBeUndefined();
    expect(offsetScale(Number.POSITIVE_INFINITY)).toBeUndefined();
  });
});
