// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * What the layout tools do to the symbols, as the settings each one changes. The size of a symbol comes from its model,
 * which only the scene knows ({@link Floor}); a symbol it does not have is left as it is.
 */
import type { BuildingConfig, MachineDef } from '../types.js';
import type { ScaledMachineDef } from '../symbol-scale.js';
import { uniqueName } from '../symbol-names.js';
import { arrange, type Arrangement } from './arrange.js';
import { newSymbol } from './footprint.js';
import { freeSpot, round, snapRect, type FloorRect, type LayoutGrid } from './geometry.js';

export interface Floor {
  /** The rectangle a symbol takes with these settings. */
  rectOf(def: MachineDef): FloorRect | null;
  /** The position that sets its rectangle there. */
  positionFor(def: MachineDef, centre: { x: number; z: number }): { x: number; z: number };
}

export type SymbolPatches = Map<string, Partial<ScaledMachineDef>>;
type Ids = ReadonlySet<string>;

/** The symbols with their changes; the others are the same objects. */
export function patched(machines: readonly MachineDef[], patches: SymbolPatches): MachineDef[] {
  return machines.map((m) => {
    const patch = patches.get(m.id);
    if (!patch) return m;
    const out = { ...m, ...patch } as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(patch)) if (value === undefined) delete out[key];
    return out as unknown as MachineDef;
  });
}

function each(
  machines: readonly MachineDef[],
  ids: Ids,
  floor: Floor,
  change: (m: MachineDef, rect: FloorRect) => Partial<ScaledMachineDef> | null
): SymbolPatches {
  const out: SymbolPatches = new Map();
  for (const m of machines) {
    const rect = ids.has(m.id) ? floor.rectOf(m) : null;
    const patch = rect && change(m, rect);
    if (patch) out.set(m.id, patch);
  }
  return out;
}

/** The placed symbols set on the grid by their nearest edges. */
export function aligned(machines: readonly MachineDef[], ids: Ids, floor: Floor, grid: LayoutGrid): SymbolPatches {
  return each(machines, ids, floor, (m, rect) => (m.toPlace ? null : floor.positionFor(m, snapRect(rect, grid))));
}

/** The symbols given the standard size of their model, their middle where it was. */
export function standardised(machines: readonly MachineDef[], ids: Ids, floor: Floor): SymbolPatches {
  return each(machines, ids, floor, (m, rect) => {
    if (m.footprint === 'standard') return null;
    const next = { footprint: 'standard' as const, symbolScale: undefined };
    return { ...next, ...floor.positionFor({ ...m, ...next }, rect) };
  });
}

/** Each symbol turned a quarter around its own middle, set on the grid again (`grid` null: where it falls). */
export function turned(machines: readonly MachineDef[], ids: Ids, floor: Floor, grid: LayoutGrid | null): SymbolPatches {
  return each(machines, ids, floor, (m, rect) => {
    const rotationY = ((m.rotationY ?? 0) + 90) % 360;
    const next = { ...rect, angle: rotationY };
    return { rotationY, ...floor.positionFor({ ...m, rotationY }, grid ? snapRect(next, grid) : next) };
  });
}

/** The symbols lined up or spread. */
export function arranged(machines: readonly MachineDef[], ids: Ids, floor: Floor, how: Arrangement): SymbolPatches {
  const rects = new Map<string, FloorRect>();
  each(machines, ids, floor, (m, rect) => {
    if (!m.toPlace) rects.set(m.id, rect);
    return null;
  });
  const centres = arrange([...rects].map(([id, rect]) => ({ id, rect })), how);
  return each(machines, new Set(centres.keys()), floor, (m, rect) => floor.positionFor(m, centres.get(m.id) ?? rect));
}

/** The symbols moved by (dx, dz). */
export function nudged(machines: readonly MachineDef[], ids: Ids, dx: number, dz: number): SymbolPatches {
  const out: SymbolPatches = new Map();
  for (const m of machines) if (ids.has(m.id) && !m.toPlace) out.set(m.id, { x: round(m.x + dx), z: round(m.z + dz) });
  return out;
}

type Room = { grid: LayoutGrid; building: Pick<BuildingConfig, 'length' | 'width'> };

/** What the placed symbols take, whose places are not free. */
function takenBy(machines: readonly MachineDef[], floor: Floor): FloorRect[] {
  return machines.filter((m) => !m.toPlace && !m.hidden).flatMap((m) => floor.rectOf(m) ?? []);
}

/** The symbols of the tray each set in the nearest free space from the middle of the floor. */
export function placed(machines: readonly MachineDef[], ids: Ids, floor: Floor, { grid, building }: Room): SymbolPatches {
  const taken = takenBy(machines, floor);
  return each(machines, ids, floor, (m, rect) => {
    const at = freeSpot(rect, taken, grid, building);
    taken.push({ ...rect, ...at });
    return { ...floor.positionFor(m, at), toPlace: undefined };
  });
}

/** Copies of the symbols, each in the nearest free space from its original, with an id and a name of its own. */
export function duplicated(machines: readonly MachineDef[], ids: Ids, floor: Floor, { grid, building }: Room, stamp: number): MachineDef[] {
  const taken = takenBy(machines, floor);
  const copies: MachineDef[] = [];
  for (const m of machines) {
    const rect = ids.has(m.id) ? floor.rectOf(m) : null;
    if (!rect) continue;
    const name = uniqueName(m.name, [...machines, ...copies]);
    const id = `machine-${stamp}-${copies.length}`;
    if (m.toPlace) {
      copies.push(newSymbol(m, id, name));
      continue;
    }
    const at = freeSpot(rect, taken, grid, building);
    taken.push({ ...rect, ...at });
    const copy: MachineDef = { ...structuredClone(m), id, name, ...floor.positionFor(m, at) };
    delete copy.markerId;
    delete copy.bubbleOffset;
    copies.push(copy);
  }
  return copies;
}
