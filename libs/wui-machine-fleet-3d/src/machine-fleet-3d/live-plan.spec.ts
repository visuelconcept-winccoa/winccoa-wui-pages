// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** What the atelier view follows live (winccoa-wui-pages#109). */
import { describe, expect, it } from 'vitest';
import type { Kpi, MachineDef } from '@visuelconcept-winccoa/wui-fleet-core/types.js';
import { REFS_GROUP, followedLines, livePlan, machineGroup } from './live-plan.js';

const hidden = (key: string, dp: string): Kpi => ({ key, label: key, dp, showInCard: false });

function welder(extra: Partial<MachineDef> = {}): MachineDef {
  return {
    id: 'W1',
    name: 'Soudeuse',
    type: 'robot',
    x: 0,
    z: 0,
    state: 'ok',
    stateDp: 'W1.State',
    stopCauseDp: 'W1.Cause',
    workOrderDp: 'W1.OF',
    commDp: 'W1.Comm',
    kpiCalcs: [{ id: 'trs', type: 'TRS', window: '24h' }],
    kpis: [
      { key: 'ctx.article', label: 'Article', dp: 'W1.Article', filterable: true },
      { key: 'ctx.contrat', label: 'Contrat', dp: 'W1.Article', filterable: true, segment: { separator: '-', index: 1 } },
      { key: 'ctx.old', label: 'Contrat (table)', dp: 'W1.Article', filterable: true, lookup: { dp: 'stma/articles.', key: 'id', field: 'spec2' } },
      { key: 'TEMP', label: 'Température', dp: 'W1.Temp' },
      hidden('INTENSITE', 'W1.I'),
      hidden('TENSION', 'W1.U'),
      { key: 'id.machine', label: 'Machine', value: 'W1' }
    ],
    ...extra
  } as unknown as MachineDef;
}

describe('followedLines', () => {
  it('keeps the lines shown in the popup, and the context ones', () => {
    expect([...followedLines(welder())].sort()).toEqual(['TEMP', 'ctx.article', 'ctx.contrat', 'ctx.old', 'id.machine']);
  });

  it('follows the "Affichage" tab over the flags of the lines', () => {
    const m = welder({ display: [{ ref: 'param:INTENSITE', inPopup: true }, { ref: 'param:TEMP', inPopup: false }] });
    const lines = followedLines(m);
    expect(lines.has('INTENSITE')).toBe(true);
    expect(lines.has('TEMP')).toBe(false);
    expect(lines.has('TENSION')).toBe(false);
  });

  it('follows no more lines than the popup shows: 10 items, the 5 fixed ones (state, cause, OF…) first', () => {
    const kpis = Array.from({ length: 14 }, (_, i): Kpi => ({ key: `P${i}`, label: `P${i}`, dp: `W1.P${i}` }));
    const lines = followedLines({ ...welder(), kpis } as MachineDef);
    expect([...lines]).toEqual(['P0', 'P1', 'P2', 'P3', 'P4']);
  });
});

describe('livePlan', () => {
  it('a machine without references: one group with its state, causes, information, KPIs and the lines it shows', () => {
    const plan = livePlan([welder()], new Map());
    expect(plan.groups.get(REFS_GROUP)).toEqual([]);
    expect([...new Set(plan.groups.get(machineGroup('W1')))].sort()).toEqual(
      ['MachineFleet3D_Kpi_W1_trs.value', 'W1.Article', 'W1.Cause', 'W1.Comm', 'W1.OF', 'W1.State', 'W1.Temp'].sort()
    );
    // Hidden lines are not followed; the article feeds its three lines.
    expect(plan.targets.has('W1.I')).toBe(false);
    expect(plan.targets.get('W1.Article')?.map((t) => t.kpiIndex)).toEqual([0, 1, 2]);
    // The table of the line translated through one, apart; none for the segment.
    expect([...plan.tables]).toEqual(['stma/articles.']);
    expect(plan.groups.get(machineGroup('W1'))).not.toContain('stma/articles.');
    expect(plan.waiting.size).toBe(0);
  });

  it('a machine with references: waits for them, then follows its bindings as they name them', () => {
    const m = welder({
      refDps: { wc: 'W1.Base.Workcenter' },
      workOrderDp: '{wc}.Context.OF',
      kpis: [{ key: 'ctx.article', label: 'Article', dp: '{wc}.Context.Article', filterable: true }]
    });
    const before = livePlan([m], new Map());
    expect(before.waiting.has('W1')).toBe(true);
    expect(before.groups.has(machineGroup('W1'))).toBe(false);
    expect(before.groups.get(REFS_GROUP)).toEqual(['W1.Base.Workcenter']);
    expect(before.targets.get('W1.Base.Workcenter')?.[0]).toMatchObject({ kind: 'ref', ref: 'W1.Base.Workcenter' });

    const after = livePlan([m], new Map([['W1.Base.Workcenter', 'WC_A']]));
    expect(after.waiting.size).toBe(0);
    expect(after.groups.get(machineGroup('W1'))).toEqual(expect.arrayContaining(['WC_A.Context.OF', 'WC_A.Context.Article']));
    expect(after.unresolved).toEqual([]);
  });

  it('a reference naming nothing: its bindings are left out and what they showed is cleared', () => {
    const m = welder({
      refDps: { wc: 'W1.Base.Workcenter' },
      workOrderDp: '{wc}.Context.OF',
      kpis: [{ key: 'ctx.article', label: 'Article', dp: '{wc}.Context.Article', filterable: true }]
    });
    const plan = livePlan([m], new Map([['W1.Base.Workcenter', '']]));
    const group = plan.groups.get(machineGroup('W1')) ?? [];
    expect(group.some((d) => d.includes('Context'))).toBe(false);
    expect(group).toContain('W1.State');
    expect(plan.unresolved).toEqual([{ machineId: 'W1', kpiIndexes: [0], fields: ['workOrder'] }]);
  });

  it('one group per machine, the references of all in one group', () => {
    const a = welder({ id: 'A', refDps: { wc: 'A.Wc' } });
    const b = welder({ id: 'B', refDps: { wc: 'B.Wc' } });
    const plan = livePlan([a, b], new Map([['A.Wc', 'WC_A']]));
    expect(plan.groups.get(REFS_GROUP)).toEqual(['A.Wc', 'B.Wc']);
    expect(plan.groups.has(machineGroup('A'))).toBe(true);
    expect(plan.groups.has(machineGroup('B'))).toBe(false);
    expect([...plan.waiting]).toEqual(['B']);
  });
});

describe('livePlan, animations following a value', () => {
  it('follows the datapoint of each animation of the model that follows a value, through a reference too', () => {
    const m = welder({ refDps: { wc: 'W1.Base' }, clipDps: { door: 'W1.Door', lift: '{wc}.Lift', old: 'W1.Old' } });
    const plan = livePlan([m], new Map([['W1.Base', 'W1_WC']]), (_m, clip) => clip !== 'old');
    expect(plan.targets.get('W1.Door')).toEqual([{ machineId: 'W1', kind: 'clip', clip: 'door' }]);
    expect(plan.targets.get('W1_WC.Lift')).toEqual([{ machineId: 'W1', kind: 'clip', clip: 'lift' }]);
    // An animation no longer following a value: its datapoint is not followed.
    expect(plan.targets.has('W1.Old')).toBe(false);
  });
});
