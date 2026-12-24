// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** A machine's state read with its own mapping: colour, label, normal state (Machine Fleet 0.12.0). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_STATE_MAPPINGS, isNormalState, machineMapping, machineStateLook, type StateMapping } from './types.js';

const MES: StateMapping = {
  id: 'mes',
  name: 'MES',
  rules: [],
  fallback: 'prod',
  states: [
    { key: 'prod', label: 'Production', color: '#00aa00', running: true },
    { key: 'setup', label: 'Réglage', color: '#0000ff' },
    { key: 'stop', label: 'Arrêt non planifié', color: '#ff00ff', fault: true }
  ],
  colors: { disconnected: '#123456' }
};
// Another mapping giving the same key "stop" another colour.
const OTHER: StateMapping = { id: 'other', name: 'Other', rules: [], fallback: 'ok', colors: { stop: '#ffaa00' }, normalState: 'stop' };

describe('machineStateLook', () => {
  it('reads each machine with its own mapping, else the first one', () => {
    expect(machineStateLook([OTHER, MES], { stateMappingId: 'mes', state: 'stop' }).color).toBe('#ff00ff');
    expect(machineStateLook([OTHER, MES], { stateMappingId: 'other', state: 'stop' }).color).toBe('#ffaa00');
    expect(machineMapping([OTHER, MES], { stateMappingId: 'gone' }).id).toBe('other');
    expect(machineMapping([], {}).id).toBe(DEFAULT_STATE_MAPPINGS[0].id);
  });

  it('labels the state, and tells a machine not connected with its mapping colour', () => {
    expect(machineStateLook([MES], { stateMappingId: 'mes', state: 'setup' })).toMatchObject({ label: 'Réglage', normal: false, offline: false });
    expect(machineStateLook([MES], { stateMappingId: 'mes', state: 'prod', commDp: 'M.Comm', connected: false })).toMatchObject({
      color: '#123456',
      offline: true,
      normal: false
    });
  });

  it('is normal in the mapping’s normal state, else in a producing one', () => {
    expect(machineStateLook([MES], { stateMappingId: 'mes', state: 'prod' }).normal).toBe(true);
    expect(machineStateLook([OTHER], { stateMappingId: 'other', state: 'stop' }).normal).toBe(true);
    expect(machineStateLook([OTHER], { stateMappingId: 'other', state: 'ok' }).normal).toBe(false);
    expect(isNormalState({ key: 'a', label: 'A', color: '#000' }, undefined)).toBe(false);
  });
});
