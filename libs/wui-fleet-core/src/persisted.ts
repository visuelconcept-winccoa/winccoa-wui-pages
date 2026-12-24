// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * What an atelier's datapoint keeps (winccoa-wui-pages#109): its configuration, not what the views compute live.
 * The document travels whole on the WebSocket — read when an atelier opens, written at each save —, so the values a
 * view received (a line's last value, the work order, the server KPIs…) are left out: they are read again live.
 */
import type { Atelier, Kpi, MachineDef } from './types.js';

/**
 * Machine fields driven live by `dpConnect`, not by an edit: left out of the saved document (but `state`, which a
 * machine always has) and of the audit trail (`state` too).
 */
export const MACHINE_LIVE_FIELDS: ReadonlySet<string> = new Set([
  'state',
  'connected',
  'stopCause',
  'stopCauseLabel',
  'workOrder',
  'operation',
  'alarmCode',
  'tiltAngle',
  'clipValues',
  // Server-computed KPI values pushed live (not config).
  'kpiCalcValues',
  'kpiCalcColors',
  // Composite ALI risk resolved live from the linked asset (the link id is config).
  'aliRiskScore',
  'aliRiskLabel',
  'aliRiskColor'
]);

/** A line as saved: the value of a line read from a datapoint is left out, a fixed value (an identity) kept. */
export function persistedKpi(k: Kpi): Kpi {
  if (typeof k.dp !== 'string' || k.dp.trim() === '' || !('value' in k)) return k;
  const out = { ...k };
  delete out.value;
  return out;
}

/** A machine as saved: its configuration and its state, its lines without their live values. */
export function persistedMachine(m: MachineDef): MachineDef {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(m)) {
    if (key !== 'state' && MACHINE_LIVE_FIELDS.has(key)) continue;
    out[key] = key === 'kpis' && Array.isArray(value) ? (value as Kpi[]).map(persistedKpi) : value;
  }
  return out as unknown as MachineDef;
}

/** An atelier as saved: its machines as {@link persistedMachine}, without `dp` (the store gives it at read). */
export function persistedAtelier(a: Atelier): Atelier {
  const out: Atelier = { ...a, machines: a.machines.map(persistedMachine) };
  delete out.dp;
  return out;
}
