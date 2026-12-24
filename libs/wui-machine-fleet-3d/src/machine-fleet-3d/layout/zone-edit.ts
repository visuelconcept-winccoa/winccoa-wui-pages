// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Zones drawn, moved and resized on the floor grid, and made from the placement markers of an atelier laid out
 * before them. Pure, no scene.
 */
import { zonesOverlap } from '@visuelconcept-winccoa/wui-fleet-core/zones.js';
import type { MachineDef, PlacementMarker, Zone } from '../types.js';
import { halfExtent, round, snapPoint, type FloorRect, type LayoutGrid } from './geometry.js';

/** What of a zone is held: its floor, or the edges by their side (n: low z, s: high z, w: low x, e: high x). */
export type ZonePart = 'body' | 'n' | 's' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se';

export type ZoneBox = Pick<Zone, 'x' | 'z' | 'w' | 'd'>;

/** Smallest side (m) of a zone. */
export const ZONE_MIN = 1;
/** Side (m) of the zone made of a marker no machine is placed from. */
const LONE_MARKER_SIDE = 4;

/** Colours given to the new zones, one after the other. */
export const ZONE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#eab308', '#64748b'];

/** What a point of the floor holds of a zone, its edges taken within `reach` (m); null beside it. */
export function zonePartAt(zone: ZoneBox, x: number, z: number, reach: number): ZonePart | null {
  const x2 = zone.x + zone.w;
  const z2 = zone.z + zone.d;
  if (x < zone.x - reach || x > x2 + reach || z < zone.z - reach || z > z2 + reach) return null;
  // On a zone small on screen, the edges leave its middle third to move it.
  const rx = Math.min(reach, zone.w / 3);
  const rz = Math.min(reach, zone.d / 3);
  const v = z <= zone.z + rz ? 'n' : z >= z2 - rz ? 's' : '';
  const h = x <= zone.x + rx ? 'w' : x >= x2 - rx ? 'e' : '';
  return (v + h || 'body') as ZonePart;
}

/** The zone between two points of the floor, on the grid, at least {@link ZONE_MIN} wide. */
export function drawnZone(a: { x: number; z: number }, b: { x: number; z: number }, grid: LayoutGrid | null): ZoneBox {
  const p = grid ? snapPoint(a.x, a.z, grid) : a;
  const q = grid ? snapPoint(b.x, b.z, grid) : b;
  return {
    x: round(Math.min(p.x, q.x)),
    z: round(Math.min(p.z, q.z)),
    w: round(Math.max(ZONE_MIN, Math.abs(q.x - p.x))),
    d: round(Math.max(ZONE_MIN, Math.abs(q.z - p.z)))
  };
}

/** A zone moved by (dx, dz), its corner on the grid. */
export function movedZone<T extends ZoneBox>(zone: T, dx: number, dz: number, grid: LayoutGrid | null): T {
  const to = { x: zone.x + dx, z: zone.z + dz };
  const p = grid ? snapPoint(to.x, to.z, grid) : to;
  return { ...zone, x: round(p.x), z: round(p.z) };
}

/** A zone whose held edges follow the pointer, the opposite ones staying where they are. */
export function resizedZone<T extends ZoneBox>(zone: T, part: ZonePart, to: { x: number; z: number }, grid: LayoutGrid | null): T {
  const p = grid ? snapPoint(to.x, to.z, grid) : to;
  let [x1, x2, z1, z2] = [zone.x, zone.x + zone.w, zone.z, zone.z + zone.d];
  if (part.includes('w')) x1 = Math.min(p.x, x2 - ZONE_MIN);
  if (part.includes('e')) x2 = Math.max(p.x, x1 + ZONE_MIN);
  if (part.includes('n')) z1 = Math.min(p.z, z2 - ZONE_MIN);
  if (part.includes('s')) z2 = Math.max(p.z, z1 + ZONE_MIN);
  return { ...zone, x: round(x1), z: round(z1), w: round(x2 - x1), d: round(z2 - z1) };
}

/** Whether a zone may stand there: over no other one. */
export function zoneFits(zone: ZoneBox, id: string | null, zones: readonly Zone[]): boolean {
  return !zones.some((k) => k.id !== id && zonesOverlap(zone, k));
}

/** The box around the machines placed from a marker, on the grid and (`margin`) a step larger; around the marker when it has none. */
export function markerZone(marker: PlacementMarker, rects: readonly FloorRect[], grid: LayoutGrid, margin = true): ZoneBox {
  const half = LONE_MARKER_SIDE / 2;
  let [x1, x2, z1, z2] = [marker.x, marker.x, marker.z, marker.z];
  if (rects.length === 0) [x1, x2, z1, z2] = [x1 - half, x2 + half, z1 - half, z2 + half];
  for (const r of rects) {
    const h = halfExtent(r);
    x1 = Math.min(x1, r.x - h.x);
    x2 = Math.max(x2, r.x + h.x);
    z1 = Math.min(z1, r.z - h.z);
    z2 = Math.max(z2, r.z + h.z);
  }
  const { step, originX, originZ } = grid;
  const down = (v: number, o: number): number => o + Math.floor((v - o) / step + 1e-6) * step;
  const up = (v: number, o: number): number => o + Math.ceil((v - o) / step - 1e-6) * step;
  const pad = margin && rects.length > 0 ? step : 0;
  const x = down(x1, originX) - pad;
  const z = down(z1, originZ) - pad;
  return { x: round(x), z: round(z), w: round(up(x2, originX) + pad - x), d: round(up(z2, originZ) + pad - z) };
}

/** The machines once a marker is gone: those placed from it stay where they are, free. */
export function withoutMarker(machines: readonly MachineDef[], markerId: string): MachineDef[] {
  return machines.map((m) => {
    if (m.markerId !== markerId) return m;
    const free = { ...m };
    delete free.markerId;
    return free;
  });
}
