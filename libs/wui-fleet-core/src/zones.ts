// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The zones of an atelier ({@link Zone}): named rectangles of the floor that do not overlap. What stands in a zone is
 * read from the positions, never stored: a machine moved to another zone belongs to it at once, and the site's
 * organisation (its îlots) is not concerned.
 */
import type { Atelier, MachineDef, Zone } from './types.js';

/** Dimension under which the atelier's view filters on the zones (filters.ts); no tag of a site is named so. */
export const ZONE_DIMENSION = '@zone';

/** Zones closer than this (m) only touch: they share an edge. */
const TOUCH = 0.01;

/** The zone a point of the floor is in, its edges included (on a shared edge: the first one). */
export function zoneAt(x: number, z: number, zones: readonly Zone[]): Zone | undefined {
  return zones.find((k) => x >= k.x && x <= k.x + k.w && z >= k.z && z <= k.z + k.d);
}

/** The zone a machine stands in; none while it is still to be placed. */
export function zoneOf(m: Pick<MachineDef, 'x' | 'z' | 'toPlace'>, zones: readonly Zone[]): Zone | undefined {
  return m.toPlace ? undefined : zoneAt(m.x, m.z, zones);
}

/** Whether two rectangles of the floor cover a common area (a shared edge is none). */
export function zonesOverlap(a: Pick<Zone, 'x' | 'z' | 'w' | 'd'>, b: Pick<Zone, 'x' | 'z' | 'w' | 'd'>): boolean {
  return (
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > TOUCH &&
    Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > TOUCH
  );
}

/** A machine as the filters see it in the atelier's view: its tags, and its zone. */
export function withZone<T extends Pick<MachineDef, 'x' | 'z' | 'toPlace' | 'tags'>>(m: T, zones: readonly Zone[]): T {
  const zone = zoneOf(m, zones);
  return zone ? { ...m, tags: { ...m.tags, [ZONE_DIMENSION]: [zone.name] } } : m;
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The zones of an atelier as stored: what is not a zone is left out (a document written by hand or imported). */
export function atelierZones(atelier: Pick<Atelier, 'zones'>): Zone[] {
  if (!Array.isArray(atelier.zones)) return [];
  return atelier.zones
    .filter((k) => k && typeof k.id === 'string' && [k.x, k.z, k.w, k.d].every(isNumber) && k.w > 0 && k.d > 0)
    .map((k) => ({ ...k, name: String(k.name ?? ''), color: /^#[\da-f]{6}$/i.test(k.color) ? k.color : '#3b82f6' }));
}
