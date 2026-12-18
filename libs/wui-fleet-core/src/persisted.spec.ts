// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** The atelier as saved, without its live values (winccoa-wui-pages#109). */
import { describe, expect, it } from 'vitest';
import { persistedAtelier, persistedMachine } from './persisted.js';
import type { Atelier, MachineDef } from './types.js';

const machine = {
  id: 'M1',
  name: 'Four 1',
  type: 'four',
  x: 1,
  z: 2,
  state: 'ok',
  connected: true,
  stopCause: 'C12',
  stopCauseLabel: 'Panne',
  workOrder: 'OF-1',
  operation: '10',
  alarmCode: 'A3',
  tiltAngle: 12,
  kpiCalcValues: { trs: 81 },
  kpiCalcColors: { trs: '#0f0' },
  aliRiskScore: 3,
  workOrderDp: '{wc}.Context.OF',
  kpis: [
    { key: 'ctx.article', label: 'Article', dp: '{wc}.Context.Article', filterable: true, value: 'SM-ND-GV-TVF10' },
    { key: 'ctx.contrat', label: 'Contrat', dp: '{wc}.Context.Article', segment: { separator: '-', index: 1 }, value: 'ND' },
    { key: 'TEMP', label: 'Température', dp: 'WC_A.Temp.Value', unit: '°C', value: 812.5 },
    { key: 'id.machine', label: 'Machine', value: 'M1' },
    { key: 'p', label: 'Sans DP', dp: '  ', value: 4 }
  ]
} as unknown as MachineDef;

describe('persistedMachine', () => {
  it('keeps the configuration and the state, drops the live fields', () => {
    const out = persistedMachine(machine) as unknown as Record<string, unknown>;
    expect(out['state']).toBe('ok');
    for (const live of ['connected', 'stopCause', 'stopCauseLabel', 'workOrder', 'operation', 'alarmCode', 'tiltAngle', 'kpiCalcValues', 'kpiCalcColors', 'aliRiskScore']) {
      expect(out).not.toHaveProperty(live);
    }
    expect(out['workOrderDp']).toBe('{wc}.Context.OF');
    expect(out['x']).toBe(1);
  });

  it('drops the value of a line read from a datapoint, keeps a fixed value', () => {
    const kpis = persistedMachine(machine).kpis ?? [];
    expect(kpis.map((k) => k.value)).toEqual([undefined, undefined, undefined, 'M1', 4]);
    expect(kpis.every((k) => k.key !== undefined && k.label !== undefined)).toBe(true);
    expect(kpis[1].segment).toEqual({ separator: '-', index: 1 });
    expect(kpis[2].unit).toBe('°C');
    expect('value' in kpis[0]).toBe(false);
  });

  it('leaves the machine given untouched', () => {
    persistedMachine(machine);
    expect(machine.workOrder).toBe('OF-1');
    expect(machine.kpis?.[2].value).toBe(812.5);
  });
});

describe('persistedAtelier', () => {
  it('drops the datapoint name and the live values of every machine', () => {
    const atelier = {
      id: 'a1',
      name: 'Atelier',
      dp: 'System1:MachineFleet3D_a1',
      revision: 4,
      building: {},
      display: { roof: true, labels: true, alertOnly: false },
      machines: [machine],
      mappings: []
    } as unknown as Atelier;
    const out = persistedAtelier(atelier);
    expect(out).not.toHaveProperty('dp');
    expect(out.revision).toBe(4);
    expect(out.machines[0]).not.toHaveProperty('workOrder');
    expect(atelier.dp).toBe('System1:MachineFleet3D_a1');
    expect(JSON.stringify(out).length).toBeLessThan(JSON.stringify(atelier).length);
  });
});
