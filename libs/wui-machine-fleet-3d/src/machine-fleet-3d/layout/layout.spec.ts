// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import type { Atelier, MachineDef, Zone } from '../types.js';
import { EditHistory, HISTORY_MAX, fromHistoryStep, historyStep } from './edit-history.js';
import { symbolRect, positionAt } from './footprint.js';
import { layoutGrid } from './geometry.js';
import { aligned, arranged, duplicated, patched, placed, standardised, turned, type Floor } from './layout-actions.js';
import { drawnZone, markerZone, movedZone, resizedZone, withoutMarker, zoneFits, zonePartAt } from './zone-edit.js';

const BUILDING = { length: 60, width: 40, bays: 2, colStep: 20 };
const GRID = layoutGrid(BUILDING, 1);
/** A model of 4.6 × 2.4 m, its middle 1 m right of its origin. */
const NATIVE = { w: 4.6, d: 2.4, cx: 1, cz: 0 };
const FLOOR: Floor = { rectOf: (m) => symbolRect(m, NATIVE), positionFor: (m, at) => positionAt(m, NATIVE, at) };
const ROOM = { grid: GRID, building: BUILDING };
const machine = (id: string, x: number, z: number, more: object = {}): MachineDef => ({ id, name: id, type: 'robot', x, z, state: 'ok', ...more });
const ids = (...list: string[]): Set<string> => new Set(list);

describe('the layout tools', () => {
  it('put an existing symbol on the grid without changing its size', () => {
    const [m] = patched([machine('A', 3.21, 1.07)], aligned([machine('A', 3.21, 1.07)], ids('A'), FLOOR, GRID));
    const r = FLOOR.rectOf(m);
    expect(r && [r.x - r.w / 2, r.z - r.d / 2]).toEqual([expect.closeTo(2, 2), expect.closeTo(0, 2)]);
    expect(m.footprint).toBeUndefined();
  });

  it('give the standard size where the symbol stands', () => {
    const before = machine('A', 3, 1, { symbolScale: 2 });
    const [m] = patched([before], standardised([before], ids('A'), FLOOR));
    expect(m).toEqual(machine('A', 5, 1, { footprint: 'standard' }));
    expect(standardised([m], ids('A'), FLOOR).size).toBe(0);
  });

  it('turn a symbol a quarter, back on the grid', () => {
    const before = machine('A', 2.5, 1.5, { footprint: 'standard', rotationY: 270 });
    expect(turned([before], ids('A'), FLOOR, GRID).get('A')).toEqual({ rotationY: 0, x: 2.5, z: 1.5 });
  });

  it('leave the symbols of the tray out of an alignment', () => {
    const list = [machine('A', 0, 0), machine('B', 5, 9), machine('C', 0, 0, { toPlace: true })];
    expect([...arranged(list, ids('A', 'B', 'C'), FLOOR, 'left').keys()]).toEqual(['A', 'B']);
  });

  it('place the symbols of the tray side by side', () => {
    const list = ['A', 'B', 'C'].map((id) => machine(id, 0, 0, { footprint: [4, 2], toPlace: true }));
    const after = patched(list, placed(list, ids('A', 'B', 'C'), FLOOR, ROOM));
    expect(after.some((m) => 'toPlace' in m)).toBe(false);
    expect(new Set(after.map((m) => `${m.x},${m.z}`)).size).toBe(3);
  });

  it('duplicate a symbol beside it, with a name and an id of its own', () => {
    const [copy] = duplicated([machine('A', 2, 1, { footprint: [4, 2], markerId: 'k', bubbleOffset: [1, 1] })], ids('A'), FLOOR, ROOM, 7);
    expect([copy.id, copy.name, copy.markerId, copy.bubbleOffset]).toEqual(['machine-7-0', 'A (2)', undefined, undefined]);
    expect([copy.x, copy.z]).not.toEqual([2, 1]);
  });
});

describe('the zones on the grid', () => {
  const zone: Zone = { id: 'z', name: 'Z', color: '#3b82f6', x: 0, z: 0, w: 10, d: 6 };

  it('are drawn from any corner, and never empty', () => {
    expect(drawnZone({ x: 4.2, z: 5.1 }, { x: -1.3, z: 0.2 }, GRID)).toEqual({ x: -1, z: 0, w: 5, d: 5 });
    expect(drawnZone({ x: 4, z: 5 }, { x: 4.1, z: 5.1 }, GRID)).toMatchObject({ w: 1, d: 1 });
  });

  it('are held by their edges, a small one by its middle too', () => {
    expect(zonePartAt(zone, 5, 3, 0.5)).toBe('body');
    expect(zonePartAt(zone, 10.2, 3, 0.5)).toBe('e');
    expect(zonePartAt(zone, 0.2, 5.9, 0.5)).toBe('sw');
    expect(zonePartAt(zone, 11, 3, 0.5)).toBeNull();
    expect(zonePartAt({ x: 0, z: 0, w: 1, d: 1 }, 0.5, 0.5, 3)).toBe('body');
  });

  it('keep the opposite edges when one is moved', () => {
    expect(resizedZone(zone, 'w', { x: 3.2, z: 0 }, GRID)).toEqual({ ...zone, x: 3, w: 7 });
    expect(resizedZone(zone, 'se', { x: -9, z: 9 }, GRID)).toEqual({ ...zone, w: 1, d: 9 });
    expect(movedZone(zone, 1.4, -2.6, GRID)).toEqual({ ...zone, x: 1, z: -3 });
    expect(zoneFits({ ...zone, x: 9 }, null, [zone])).toBe(false);
    expect(zoneFits({ ...zone, x: 9 }, 'z', [zone])).toBe(true);
  });

  it('take the place of a marker, its machines staying where they are', () => {
    const marker = { id: 'k', label: 'C7', x: 0, z: 0 };
    const rects = [{ x: 5, z: 2, w: 4, d: 2, angle: 0 }];
    expect(markerZone(marker, rects, GRID)).toEqual({ x: -1, z: -1, w: 9, d: 5 });
    expect(markerZone(marker, rects, GRID, false)).toEqual({ x: 0, z: 0, w: 7, d: 3 });
    expect(markerZone(marker, [], GRID)).toEqual({ x: -2, z: -2, w: 4, d: 4 });
    expect(withoutMarker([machine('A', 5, 2, { markerId: 'k' })], 'k')).toEqual([machine('A', 5, 2)]);
  });
});

describe('undo', () => {
  const atelier = (machines: MachineDef[], more: object = {}): Atelier =>
    ({ id: 'a', name: 'A', building: BUILDING, display: { roof: true }, machines, mappings: [], ...more }) as unknown as Atelier;

  it('comes back to each change, and forward until a new one', () => {
    const h = new EditHistory();
    h.start('0');
    h.commit('1');
    h.commit('1');
    h.commit('2');
    expect([h.undo(), h.undo(), h.undo(), h.canUndo]).toEqual(['1', '0', null, false]);
    expect(h.redo()).toBe('1');
    h.commit('3');
    expect([h.canRedo, h.undo()]).toEqual([false, '1']);
  });

  it('keeps nothing before the session, and a bounded number of steps', () => {
    const h = new EditHistory();
    h.commit('x');
    expect(h.canUndo).toBe(false);
    h.start('0');
    for (let i = 1; i <= HISTORY_MAX + 5; i++) h.commit(String(i));
    let steps = 0;
    while (h.undo() !== null) steps++;
    expect(steps).toBe(HISTORY_MAX);
  });

  it('live values are no change, and stay when one is undone', () => {
    const before = historyStep(atelier([machine('A', 1, 1)]));
    const live = machine('A', 9, 9, { state: 'alarm', stopCause: 4 });
    expect(historyStep(atelier([{ ...live, x: 1, z: 1 }]))).toBe(before);
    expect(fromHistoryStep(before, [live]).machines).toEqual([machine('A', 1, 1, { state: 'alarm', stopCause: 4 })]);
  });

  it('an undone step saved again is not a new one', () => {
    const before = historyStep(atelier([machine('A', 1, 1)], { zones: [{ id: 'z', w: 2, d: 1 }], revision: 3 }));
    const doc = fromHistoryStep(before, [machine('A', 9, 9)]);
    const rebuilt = { revision: 5, landing: true, ...doc, zones: [{ d: 1, id: 'z', w: 2 }] } as unknown as Atelier;
    expect(historyStep(rebuilt)).toBe(before);
  });
});
