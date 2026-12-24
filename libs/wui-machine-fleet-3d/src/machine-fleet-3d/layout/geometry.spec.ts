// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { arrange } from './arrange.js';
import { modelOrigin, modelScale, newSymbol, positionAt, standardFootprint, symbolRect } from './footprint.js';
import { freeSpot, layoutGrid, overlapping, rectsOverlap, snapPoint, snapRect, type FloorRect } from './geometry.js';
import type { MachineDef } from '../types.js';

const BUILDING = { length: 60, width: 40, bays: 2, colStep: 7.3 };
const GRID = layoutGrid({ ...BUILDING, colStep: 20 }, 1);
const rect = (x: number, z: number, w: number, d: number, angle = 0): FloorRect => ({ x, z, w, d, angle });
/** The furnace as measured: its middle 0.6 m left of its origin. */
const FURNACE = { w: 12.3, d: 9, cx: -0.6, cz: 0 };
const def = (more: object = {}): MachineDef => ({ id: 'M', name: 'M', type: 'four', x: 4.37, z: -2.11, state: 'ok', ...more });

describe('the grid', () => {
  it('sets a symbol by its edges, whatever its width', () => {
    expect(snapRect(rect(2.2, 3.1, 5, 3), GRID)).toEqual({ x: 2.5, z: 3.5 });
    expect(snapRect(rect(2.2, 3.1, 4, 2), GRID)).toEqual({ x: 2, z: 3 });
    // Turned a quarter, its width is along z.
    expect(snapRect(rect(2.2, 3.1, 5, 2, 90), GRID)).toEqual({ x: 2, z: 3.5 });
  });

  it('is drawn to a line of columns off its step', () => {
    const grid = layoutGrid(BUILDING, 5);
    expect(grid.guidesX.slice(0, 3)).toEqual([-30, -22.7, -15.4]);
    expect(snapRect(rect(-20.5, 0, 4, 4), grid).x).toBe(-20.7);
  });

  it('starts at the corner of the building', () => {
    expect(snapPoint(0.2, 0.2, layoutGrid({ ...BUILDING, length: 61 }, 1))).toEqual({ x: 0.5, z: 0 });
  });
});

describe('overlaps', () => {
  it('two symbols side by side only touch', () => {
    expect(rectsOverlap(rect(0, 0, 4, 2), rect(4, 0, 4, 2))).toBe(false);
    expect(rectsOverlap(rect(0, 0, 4, 2), rect(3.5, 0, 4, 2))).toBe(true);
  });

  it('are told for turned symbols as they stand', () => {
    // The corner of one is within the other's bounding box, not in it.
    expect(rectsOverlap(rect(0, 0, 10, 1, 45), rect(3, 3, 2, 2))).toBe(false);
    expect(rectsOverlap(rect(0, 0, 10, 1, -45), rect(3, 3, 2, 2))).toBe(true);
  });

  it('names the symbols that overlap', () => {
    const items = [['a', 0], ['b', 3], ['c', 7], ['d', 20]].map(([id, x]) => ({ id: String(id), rect: rect(Number(x), 0, 4, 4) }));
    expect([...overlapping(items)].sort()).toEqual(['a', 'b']);
  });

  it('a new symbol takes the nearest free place, its own when the floor is full', () => {
    expect(freeSpot(rect(0, 0, 4, 4), [], GRID, BUILDING)).toEqual({ x: 0, z: 0 });
    const spot = freeSpot(rect(0, 0, 4, 4), [rect(0, 0, 4, 4)], GRID, BUILDING);
    expect(Math.max(Math.abs(spot.x), Math.abs(spot.z))).toBe(4);
    expect(freeSpot(rect(0, 0, 4, 4), [rect(0, 0, 60, 40)], GRID, BUILDING)).toEqual({ x: 0, z: 0 });
  });
});

describe('the size of a symbol', () => {
  it('standard, is its model in whole metres', () => {
    expect(standardFootprint({ w: 4.9, d: 3 })).toEqual([5, 3]);
    expect(standardFootprint({ w: 13.02, d: 2.6 })).toEqual([13, 3]);
    expect(standardFootprint({ w: 0.4, d: 0.4 })).toEqual([1, 1]);
  });

  it('without a footprint, a former atelier is drawn as it was', () => {
    const old = def({ symbolScale: 1.5, rotationY: 90 });
    expect(modelScale(old, FURNACE)).toBe(1.5);
    expect(modelOrigin(old, FURNACE)).toEqual({ x: 4.37, z: -2.11 });
  });

  it('fits the model without stretching it, centred on the position', () => {
    const m = def({ footprint: [6, 9] });
    expect(modelScale(m, FURNACE)).toBeCloseTo(6 / 12.3);
    expect(modelOrigin(m, FURNACE).x).toBeCloseTo(4.37 + 0.6 * (6 / 12.3));
    expect(symbolRect(m, FURNACE)).toEqual({ x: 4.37, z: -2.11, w: 6, d: 9, angle: 0 });
  });

  it('a position gives back the rectangle it was asked for, turned or not', () => {
    for (const m of [def(), def({ rotationY: 90 }), def({ rotationY: 180, footprint: 'standard' }), def({ symbolScale: 2 })]) {
      const at = positionAt(m, FURNACE, { x: 10, z: -5 });
      const { x, z } = symbolRect({ ...m, ...at }, FURNACE);
      expect([x, z]).toEqual([expect.closeTo(10, 2), expect.closeTo(-5, 2)]);
    }
  });

  it('a new symbol is standard, unless it brings its own', () => {
    const made = newSymbol(def({ symbolScale: 3, markerId: 'k' }), 'N', 'New');
    expect(made).toEqual(def({ id: 'N', name: 'New', x: 0, z: 0, footprint: 'standard', toPlace: true }));
    expect(newSymbol(def({ footprint: [2, 2] }), 'N', 'New').footprint).toEqual([2, 2]);
  });
});

describe('several symbols', () => {
  const items = [{ id: 'a', rect: rect(0, 0, 4, 2) }, { id: 'b', rect: rect(6, 5, 2, 2) }, { id: 'c', rect: rect(20, 9, 2, 4) }];

  it('line up by an edge or their centres', () => {
    expect([...arrange(items, 'left').values()].map((p) => p.x)).toEqual([0, -1, -1]);
    expect([...arrange(items, 'bottom').values()].map((p) => p.z)).toEqual([10, 10, 9]);
    expect(new Set([...arrange(items, 'center-z').values()].map((p) => p.z)).size).toBe(1);
  });

  it('are spread with the same gap, the ends in place', () => {
    // From -2 to 21: 23 m, 8 of them taken, two gaps of 7.5.
    expect([...arrange(items, 'spread-x').entries()].map(([id, p]) => [id, p.x])).toEqual([['a', 0], ['b', 10.5], ['c', 20]]);
    expect(arrange(items.slice(0, 2), 'spread-x').size).toBe(0);
  });
});
