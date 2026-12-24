// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { filterDimensions, matchesFilter } from './filters.js';
import type { MachineDef, Zone } from './types.js';
import { ZONE_DIMENSION, atelierZones, withZone, zoneOf, zonesOverlap } from './zones.js';

const A: Zone = { id: 'a', name: 'Welding', color: '#3b82f6', x: 0, z: 0, w: 10, d: 6 };
const B: Zone = { ...A, id: 'b', name: 'Machining', x: 10 };
const at = (x: number, z: number): MachineDef => ({ id: `${x}-${z}`, name: 'M', type: 'cabinet', x, z, state: 'ok' });

describe('the zones of an atelier', () => {
  it('a machine is in the zone its centre stands in, and in none while to be placed', () => {
    expect(zoneOf(at(5, 3), [A, B])).toBe(A);
    expect(zoneOf(at(12, 3), [A, B])).toBe(B);
    expect(zoneOf(at(5, 7), [A, B])).toBeUndefined();
    expect(zoneOf({ ...at(5, 3), toPlace: true }, [A, B])).toBeUndefined();
  });

  it('zones sharing an edge do not overlap', () => {
    expect(zonesOverlap(A, B)).toBe(false);
    expect(zonesOverlap(A, { ...B, x: 9 })).toBe(true);
  });

  it('is a filter dimension beside the tags of the machine', () => {
    const machines = [{ ...at(5, 3), tags: { Line: ['L1'] } }, at(12, 3), at(50, 50)].map((m) => withZone(m, [A, B]));
    expect(filterDimensions(machines)).toEqual([
      { key: 'Line', values: ['L1'] },
      { key: ZONE_DIMENSION, values: ['Machining', 'Welding'] }
    ]);
    expect(machines.map((m) => matchesFilter(m, { [ZONE_DIMENSION]: ['Welding'] }))).toEqual([true, false, false]);
  });

  it('leaves out of a stored atelier what is not a zone', () => {
    const zones = [A, { ...B, w: 0 }, null, { ...B, x: '3' }, { ...B, color: 'red' }] as unknown as Zone[];
    expect(atelierZones({ zones })).toEqual([A, { ...B, color: '#3b82f6' }]);
    expect(atelierZones({})).toEqual([]);
  });
});
