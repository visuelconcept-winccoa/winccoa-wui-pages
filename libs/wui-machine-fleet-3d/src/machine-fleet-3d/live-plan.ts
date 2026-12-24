// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * What the atelier view follows live, and how (winccoa-wui-pages#109). Pure, tested by live-plan.spec.ts.
 *
 * - **The references first**, in a group of their own: a machine's own group is opened once its references are all
 *   known (#376), not with its bindings left out first and redone at their answer.
 * - **One group per machine**: a change sends that machine's values only (a `dpConnect` sends every value it follows
 *   at each change), and a reference naming another datapoint redoes that machine only.
 * - **The lines shown only** — in the popup — and the context ones: the others show nowhere in the view,
 *   the machine dashboard follows its own when it opens.
 * - **The tables** (a line's `lookup`, #373) apart, never in a group (winccoa-wui-pages#107).
 */
import { lineTable } from '@visuelconcept-winccoa/wui-fleet-core/lookup.js';
import { liveTargets, refTargets, resolveMachine } from '@visuelconcept-winccoa/wui-fleet-core/state-eval.js';
import type { MachineDef } from '@visuelconcept-winccoa/wui-fleet-core/types.js';
import { isContextParam } from './dashboard-lines.js';
import { normDp } from './data/dp-utils.js';
import { shownSlots } from './types.js';

export type DpKind = 'input' | 'kpi' | 'kpiCalc' | 'cause' | 'workOrder' | 'operation' | 'alarmCode' | 'comm' | 'tilt' | 'clip' | 'ref';

/** What a datapoint's value feeds, on one machine. */
export interface DpTarget {
  machineId: string;
  kind: DpKind;
  /** For kind 'ref': the reference's datapoint element (normalized), whose value names a datapoint (#376). */
  ref?: string;
  kpiIndex?: number;
  /** For kind 'kpiCalc': the MachineKpi.id this server DP feeds. */
  kpiCalcId?: string;
  /** For kind 'input': the input of the machine's mapping (winccoa-fra-msp-stma#339). */
  input?: string;
  /** For kind 'cause': the rank of the stop-cause source. */
  cause?: number;
  /** For kind 'clip': the animation of the machine's model this value sets (`MachineDef.clipDps`). */
  clip?: string;
}

/** DP-name prefix used by the kpiCalc manager for its per-KPI datapoints. */
export const KPI_CALC_PREFIX = 'MachineFleet3D_Kpi_';

/** Mirror of the manager's id→DP-name sanitiser. */
export function sanitizeKpiId(id: string): string {
  return id.replaceAll(/[^A-Za-z0-9_]/g, '_');
}

/** The group of the references. */
export const REFS_GROUP = 'refs';

/** The group of a machine. */
export function machineGroup(id: string): string {
  return `machine:${id}`;
}

/**
 * The lines of a machine the view follows: those shown in its popup, and the context ones (article,
 * contract… and the fixed identities).
 */
export function followedLines(m: MachineDef): Set<string> {
  const out = new Set<string>();
  for (const s of shownSlots(m)) if (s.kind === 'param' && s.param && s.inPopup) out.add(s.param.key);
  for (const k of m.kpis ?? []) if (isContextParam(k)) out.add(k.key);
  return out;
}

/** A binding written with a reference that names nothing now: what the machine shows of it is cleared. */
export interface Unresolved {
  machineId: string;
  /** Lines through such a reference. */
  kpiIndexes: number[];
  /** Work order, operation, alarm code through such a reference. */
  fields: ('workOrder' | 'operation' | 'alarmCode')[];
}

export interface LivePlan {
  /** Groups to follow (name → datapoints): {@link REFS_GROUP}, and each machine whose references are known. */
  groups: Map<string, string[]>;
  /** Every datapoint followed (normalized) → what its value feeds. */
  targets: Map<string, DpTarget[]>;
  /** The tables of the lines followed that are translated through one. */
  tables: Set<string>;
  /** The references (raw, as bound). */
  refs: string[];
  /** Machines whose references are not all known yet: not followed yet. */
  waiting: Set<string>;
  unresolved: Unresolved[];
}

/**
 * What to follow for `machines`, their references naming what `refValues` says (normalized reference → datapoint
 * named, '' for none; absent: not known yet). `followsValue`: whether an animation of a machine's model follows a value
 * (`Atelier.valueAnimations`) — the datapoint of one that no longer does is not followed.
 */
export function livePlan(
  machines: readonly MachineDef[],
  refValues: ReadonlyMap<string, string>,
  followsValue: (m: MachineDef, clip: string) => boolean = () => true
): LivePlan {
  const plan: LivePlan = { groups: new Map(), targets: new Map(), tables: new Set(), refs: [], waiting: new Set(), unresolved: [] };
  const refs = new Set<string>();
  const add = (dpe: string, target: DpTarget, dps?: string[]): void => {
    const key = normDp(dpe);
    const list = plan.targets.get(key) ?? [];
    list.push(target);
    plan.targets.set(key, list);
    dps?.push(dpe);
  };
  for (const def of machines) {
    const own = refTargets(def);
    for (const dpe of own) {
      add(dpe, { machineId: def.id, kind: 'ref', ref: normDp(dpe) });
      refs.add(dpe);
    }
    if (!own.every((dpe) => refValues.has(normDp(dpe)))) {
      plan.waiting.add(def.id);
      continue;
    }
    const m = resolveMachine(def, (dpe) => refValues.get(normDp(dpe)));
    const dps: string[] = [];
    // The state from the inputs of the machine's mapping and its stop-cause sources (winccoa-fra-msp-stma#339).
    for (const t of liveTargets(m)) {
      add(t.dpe, t.input !== undefined ? { machineId: m.id, kind: 'input', input: t.input } : { machineId: m.id, kind: 'cause', cause: t.cause }, dps);
    }
    const shown = followedLines(def);
    const unresolved: Unresolved = { machineId: def.id, kpiIndexes: [], fields: [] };
    for (const [kpiIndex, k] of (m.kpis ?? []).entries()) {
      if (k.dp) {
        if (!shown.has(k.key)) continue;
        add(k.dp, { machineId: m.id, kind: 'kpi', kpiIndex }, dps);
        // A line translated through a table (the contract of the article, #373): the table too, unless a segment of
        // the line's value replaces it.
        const table = lineTable(k);
        if (table) plan.tables.add(table);
      } else if (def.kpis?.[kpiIndex]?.dp) {
        unresolved.kpiIndexes.push(kpiIndex);
      }
    }
    // Server-computed KPIs: the value the kpiCalc manager writes/archives.
    for (const k of m.kpiCalcs ?? []) {
      add(`${KPI_CALC_PREFIX}${sanitizeKpiId(m.id)}_${sanitizeKpiId(k.id)}.value`, { machineId: m.id, kind: 'kpiCalc', kpiCalcId: k.id }, dps);
    }
    const infoDps: [string | undefined, DpKind][] = [
      [m.workOrderDp, 'workOrder'],
      [m.operationDp, 'operation'],
      [m.alarmCodeDp, 'alarmCode'],
      [m.commDp, 'comm'],
      [m.tiltDp, 'tilt']
    ];
    for (const [dp, kind] of infoDps) if (dp) add(dp, { machineId: m.id, kind }, dps);
    for (const [clip, dp] of Object.entries(m.clipDps ?? {})) if (dp && followsValue(def, clip)) add(dp, { machineId: m.id, kind: 'clip', clip }, dps);
    // OF, operation, alarm code through a reference without a value (#376).
    if (def.workOrderDp && !m.workOrderDp) unresolved.fields.push('workOrder');
    if (def.operationDp && !m.operationDp) unresolved.fields.push('operation');
    if (def.alarmCodeDp && !m.alarmCodeDp) unresolved.fields.push('alarmCode');
    if (unresolved.kpiIndexes.length > 0 || unresolved.fields.length > 0) plan.unresolved.push(unresolved);
    plan.groups.set(machineGroup(def.id), dps);
  }
  plan.refs = [...refs];
  plan.groups.set(REFS_GROUP, plan.refs);
  return plan;
}
