// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The floor of an atelier as a grid: rectangles set on it, what they cover and where there is room. Metres, `x` along
 * the building's length and `z` along its width, the origin at its centre. Pure, no scene.
 */
import type { BuildingConfig } from '../types.js';

/** A rectangle of the floor: its centre, its size along its own axes, its rotation (degrees, as `rotationY`). */
export interface FloorRect {
  x: number;
  z: number;
  w: number;
  d: number;
  angle: number;
}

/** The steps (m) offered for the grid. */
export const GRID_STEPS = [0.5, 1, 2, 5] as const;
export const DEFAULT_GRID_STEP = 1;

/** The layout grid: its lines start at the building's corner, its guides are the lines of columns. */
export interface LayoutGrid {
  step: number;
  originX: number;
  originZ: number;
  guidesX: number[];
  guidesZ: number[];
}

/** Rectangles overlapping by less than this (m) only touch. */
const TOUCH = 0.02;
/** Column step of a building that sets none (as building-builder.ts). */
const COLUMN_STEP = 20;

/** To the millimetre: sums of steps keep no float dust. */
export const round = (v: number): number => Math.round(v * 1000) / 1000 || 0;

/** The step of an atelier's grid, one of {@link GRID_STEPS}. */
export function gridStepOf(step: number | undefined): number {
  return GRID_STEPS.find((s) => s === step) ?? DEFAULT_GRID_STEP;
}

export function layoutGrid(building: Pick<BuildingConfig, 'length' | 'width' | 'bays' | 'colStep'>, step: number): LayoutGrid {
  const originX = -building.length / 2;
  const originZ = -building.width / 2;
  const colStep = building.colStep || COLUMN_STEP;
  const bays = Math.max(1, building.bays);
  const guidesX: number[] = [];
  for (let x = originX; x <= building.length / 2 + 0.1; x += colStep) guidesX.push(round(x));
  const guidesZ = Array.from({ length: bays + 1 }, (_, i) => round(originZ + (i * building.width) / bays));
  return { step, originX, originZ, guidesX, guidesZ };
}

/** Half the size of a rotated rectangle along x and z. */
export function halfExtent(r: Pick<FloorRect, 'w' | 'd' | 'angle'>): { x: number; z: number } {
  const a = (r.angle * Math.PI) / 180;
  const cos = Math.abs(Math.cos(a));
  const sin = Math.abs(Math.sin(a));
  return { x: round((cos * r.w + sin * r.d) / 2), z: round((sin * r.w + cos * r.d) / 2) };
}

/** A span of half-size `half` moved so that an edge falls on the nearest grid line, or line of columns. */
function snapAxis(centre: number, half: number, origin: number, step: number, guides: readonly number[]): number {
  const low = centre - half;
  let best = origin + Math.round((low - origin) / step) * step + half;
  for (const guide of guides) {
    for (const c of [guide + half, guide - half]) {
      if (Math.abs(c - centre) < Math.abs(best - centre) - 1e-6) best = c;
    }
  }
  return round(best);
}

/** The centre of a rectangle set on the grid by its edges: two symbols of any width stand side by side. */
export function snapRect(r: FloorRect, grid: LayoutGrid): { x: number; z: number } {
  const half = halfExtent(r);
  return {
    x: snapAxis(r.x, half.x, grid.originX, grid.step, grid.guidesX),
    z: snapAxis(r.z, half.z, grid.originZ, grid.step, grid.guidesZ)
  };
}

/** A point on the nearest crossing of the grid. */
export function snapPoint(x: number, z: number, grid: LayoutGrid): { x: number; z: number } {
  return snapRect({ x, z, w: 0, d: 0, angle: 0 }, grid);
}

function corners(r: FloorRect): [number, number][] {
  const a = (r.angle * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([sx, sz]) => {
    const lx = (sx * r.w) / 2;
    const lz = (sz * r.d) / 2;
    return [r.x + lx * cos + lz * sin, r.z - lx * sin + lz * cos];
  });
}

/** The four corners of a rectangle, in order around it. */
export const rectCorners = corners;

/** Whether two rectangles, turned as they are, cover a common area (touching is none). */
export function rectsOverlap(a: FloorRect, b: FloorRect): boolean {
  const ca = corners(a);
  const cb = corners(b);
  for (const angle of [a.angle, a.angle + 90, b.angle, b.angle + 90]) {
    const t = (angle * Math.PI) / 180;
    const ux = Math.cos(t);
    const uz = -Math.sin(t);
    const pa = ca.map(([x, z]) => x * ux + z * uz);
    const pb = cb.map(([x, z]) => x * ux + z * uz);
    if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) <= TOUCH) return false;
  }
  return true;
}

/** Whether a point is on a rectangle. */
export function rectHolds(r: FloorRect, x: number, z: number): boolean {
  const a = (r.angle * Math.PI) / 180;
  const dx = x - r.x;
  const dz = z - r.z;
  const lx = dx * Math.cos(a) - dz * Math.sin(a);
  const lz = dx * Math.sin(a) + dz * Math.cos(a);
  return Math.abs(lx) <= r.w / 2 && Math.abs(lz) <= r.d / 2;
}

/** The ids of the rectangles that overlap another one. Swept along x: thousands of symbols stay cheap at each move. */
export function overlapping(items: readonly { id: string; rect: FloorRect }[]): Set<string> {
  const spans = items
    .map(({ id, rect }) => {
      const half = halfExtent(rect).x;
      return { id, rect, x1: rect.x - half, x2: rect.x + half };
    })
    .sort((a, b) => a.x1 - b.x1);
  const out = new Set<string>();
  for (let i = 0; i < spans.length; i++) {
    for (let j = i + 1; j < spans.length && spans[j].x1 < spans[i].x2; j++) {
      if (!rectsOverlap(spans[i].rect, spans[j].rect)) continue;
      out.add(spans[i].id);
      out.add(spans[j].id);
    }
  }
  return out;
}

/** Whether a rectangle stands on the building's floor. */
export function insideBuilding(r: FloorRect, building: Pick<BuildingConfig, 'length' | 'width'>): boolean {
  const half = halfExtent(r);
  return Math.abs(r.x) + half.x <= building.length / 2 + TOUCH && Math.abs(r.z) + half.z <= building.width / 2 + TOUCH;
}

/** The free place nearest to `r`'s own, on the grid and in the building; its own when there is no room left. */
export function freeSpot(
  r: FloorRect,
  taken: readonly FloorRect[],
  grid: LayoutGrid,
  building: Pick<BuildingConfig, 'length' | 'width'>
): { x: number; z: number } {
  const start = snapRect(r, grid);
  const step = Math.max(1, grid.step);
  const rings = Math.ceil(Math.max(building.length, building.width) / step);
  const free = (x: number, z: number): boolean => {
    const rect = { ...r, x, z };
    return insideBuilding(rect, building) && !taken.some((t) => rectsOverlap(rect, t));
  };
  for (let ring = 0; ring <= rings; ring++) {
    let best: { x: number; z: number; dist: number } | null = null;
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        const dist = Math.hypot(i, j);
        if (best && dist >= best.dist) continue;
        const x = round(start.x + i * step);
        const z = round(start.z + j * step);
        if (free(x, z)) best = { x, z, dist };
      }
    }
    if (best) return { x: best.x, z: best.z };
  }
  return start;
}
