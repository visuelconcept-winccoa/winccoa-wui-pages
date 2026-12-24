// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The machine list of the atelier grouped by zone (mf-config-panel.ts): one group per zone that holds a machine, in the
 * order of the atelier's zones, then the machines in no zone — those still to place among them. Each group counts its
 * machines as the zone's name on the floor does (`fleetStats`: faults, stops, production, not connected). Pure, tested
 * by machine-groups.spec.ts.
 */
import { zoneOf } from '@visuelconcept-winccoa/wui-fleet-core/zones.js';
import { fleetStats, type FleetStats, type MachineDef, type StateDef, type Zone } from './types.js';

/** Key of the group of the machines in no zone (no zone id starts with `@`). */
export const NO_ZONE = '@none';

export interface MachineGroup {
  /** The zone's id, or {@link NO_ZONE}. */
  key: string;
  /** Absent for the machines in no zone. */
  zone?: Zone;
  /** In the order they were given. */
  machines: MachineDef[];
  stats: FleetStats;
}

/** The machines by zone, each group keeping the order of `machines`; zones without a machine are left out. */
export function groupByZone(machines: readonly MachineDef[], zones: readonly Zone[], states: readonly StateDef[]): MachineGroup[] {
  const byZone = new Map<string, MachineDef[]>(zones.map((z) => [z.id, []]));
  const outside: MachineDef[] = [];
  for (const m of machines) {
    const zone = zoneOf(m, zones);
    const list = zone ? byZone.get(zone.id) : undefined;
    if (list) list.push(m);
    else outside.push(m);
  }
  const groups: MachineGroup[] = zones
    .filter((z) => (byZone.get(z.id) ?? []).length > 0)
    .map((zone) => {
      const list = byZone.get(zone.id) ?? [];
      return { key: zone.id, zone, machines: list, stats: fleetStats(list, states) };
    });
  if (outside.length > 0) groups.push({ key: NO_ZONE, machines: outside, stats: fleetStats(outside, states) });
  return groups;
}
