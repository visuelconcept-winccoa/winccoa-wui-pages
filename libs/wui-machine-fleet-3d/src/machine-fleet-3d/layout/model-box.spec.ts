// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { BOX_MAX, BOX_MIN, boundsOf, boxOf, chosenBounds, ownModelBox, readModelBoxes, withModelBox } from './model-box.js';
import { standardFootprint, symbolRect } from './footprint.js';
import type { MachineDef } from '../types.js';

const WHOLE = { w: 6.2, d: 3.4, cx: 0, cz: 0.4, y: 0, h: 2.5 };
// A furnace whose door, open in the model, sticks out 1.2 m in front: its mf-footprint leaves it out.
const FOOTPRINT = { w: 4.8, d: 3.4, cx: -0.7, cz: 0.4, y: 0, h: 2.4 };

describe('model box', () => {
  it('takes the atelier’s box first, then the model’s mf-footprint, then the whole model', () => {
    expect(chosenBounds({ w: 4, d: 3, h: 2 }, FOOTPRINT, WHOLE)).toEqual({ bounds: { w: 4, d: 3, h: 2, cx: 0, cz: 0, y: 0 }, source: 'atelier' });
    expect(chosenBounds(undefined, FOOTPRINT, WHOLE)).toEqual({ bounds: FOOTPRINT, source: 'glb' });
    expect(chosenBounds(undefined, null, WHOLE)).toEqual({ bounds: WHOLE, source: 'model' });
  });

  it('lays a symbol out by its box: the door left out of its standard size and of its rectangle', () => {
    expect(standardFootprint(WHOLE)).toEqual([7, 4]);
    expect(standardFootprint(FOOTPRINT)).toEqual([5, 4]);
    const legacy: MachineDef = { id: 'F1', name: 'F1', type: 'glb', x: 10, z: 0, state: 'ok' };
    // A symbol laid out before keeps its position: its rectangle is the box's, where the box stands in the model.
    expect(symbolRect(legacy, FOOTPRINT)).toEqual({ x: 9.3, z: 0.4, w: 4.8, d: 3.4, angle: 0 });
  });

  it('keeps a box to the centimetre, its zero offsets left out, and back', () => {
    const box = boxOf({ w: 4.8049, d: 3.4, h: 2.4, cx: -0.7, cz: 0, y: 0.001 });
    expect(box).toEqual({ w: 4.8, d: 3.4, h: 2.4, x: -0.7 });
    expect(boundsOf(box)).toEqual({ w: 4.8, d: 3.4, h: 2.4, cx: -0.7, cz: 0, y: 0 });
  });

  it('checks what is typed or read: sizes within bounds, offsets finite, anything else refused', () => {
    expect(ownModelBox({ w: 0.01, d: 500, h: 2, x: 1.234 })).toEqual({ w: BOX_MIN, d: BOX_MAX, h: 2, x: 1.23 });
    expect(ownModelBox({ w: 0, d: 1, h: 1 })).toBeNull();
    expect(ownModelBox({ w: 1, d: 1 })).toBeNull();
    expect(ownModelBox({ w: 1, d: 1, h: 1, z: Number.NaN })).toBeNull();
    expect(ownModelBox(null)).toBeNull();
    expect(readModelBoxes({ 'dp:Four': { w: 4, d: 3, h: 2 }, 'dp:Bad': { w: 'x' }, '': { w: 1, d: 1, h: 1 } })).toEqual({ 'dp:Four': { w: 4, d: 3, h: 2 } });
    expect(readModelBoxes(undefined)).toEqual({});
  });

  it('sets a model’s box, or gives the model its own back, without touching the others', () => {
    const all = { 'dp:Four': { w: 4, d: 3, h: 2 } };
    const set = withModelBox(all, 'dp:Presse', { w: 2, d: 2, h: 3 });
    expect(set).toEqual({ 'dp:Four': { w: 4, d: 3, h: 2 }, 'dp:Presse': { w: 2, d: 2, h: 3 } });
    expect(withModelBox(set, 'dp:Four', null)).toEqual({ 'dp:Presse': { w: 2, d: 2, h: 3 } });
    expect(all).toEqual({ 'dp:Four': { w: 4, d: 3, h: 2 } });
  });
});
