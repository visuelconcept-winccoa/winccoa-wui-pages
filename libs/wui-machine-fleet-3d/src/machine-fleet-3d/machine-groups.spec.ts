// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** The machine list grouped by zone (mf-config-panel.ts). */
import { describe, expect, it } from 'vitest';
import { BUILTIN_STATES, type MachineDef, type Zone } from './types.js';
import { NO_ZONE, groupByZone } from './machine-groups.js';

const zone = (id: string, x: number): Zone => ({ id, name: id.toUpperCase(), color: '#336699', x, z: 0, w: 10, d: 10 });
const machine = (id: string, x: number, state = 'ok', extra: Partial<MachineDef> = {}): MachineDef =>
  ({ id, name: id, type: 'cnc', x, z: 5, state, ...extra }) as MachineDef;

const ZONES = [zone('a', 0), zone('b', 20), zone('c', 40)];

describe('groupByZone', () => {
  it('one group per zone holding a machine, in the order of the zones, then the machines in no zone', () => {
    const groups = groupByZone([machine('m1', 45), machine('m2', 5), machine('m3', 100), machine('m4', 42)], ZONES, BUILTIN_STATES);
    expect(groups.map((g) => g.key)).toEqual(['a', 'c', NO_ZONE]);
    expect(groups.map((g) => g.machines.map((m) => m.id))).toEqual([['m2'], ['m1', 'm4'], ['m3']]);
    expect(groups[0].zone?.name).toBe('A');
    expect(groups[2].zone).toBeUndefined();
  });

  it('puts a machine still to place in no zone, wherever it stands', () => {
    const groups = groupByZone([machine('m1', 5, 'ok', { toPlace: true })], ZONES, BUILTIN_STATES);
    expect(groups.map((g) => g.key)).toEqual([NO_ZONE]);
  });

  it('counts each group as the zone on the floor does', () => {
    const groups = groupByZone(
      [machine('m1', 1), machine('m2', 2, 'warn'), machine('m3', 3, 'stop'), machine('m4', 4, 'ok', { connected: false, commDp: 'M4.Comm' })],
      ZONES,
      BUILTIN_STATES
    );
    expect(groups[0].stats).toEqual({ fault: 1, stop: 1, production: 1, offline: 1 });
  });

  it('gives no group for no machine', () => {
    expect(groupByZone([], ZONES, BUILTIN_STATES)).toEqual([]);
  });
});
