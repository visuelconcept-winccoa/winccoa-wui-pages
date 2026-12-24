// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The size of a symbol on the floor. Standard: its model's own size rounded up to whole metres, so that symbols line
 * up on the grid and keep their real proportions (a gantry is not a cabinet). Its own: the metres typed. Either way
 * the model is scaled evenly to fit in it and centred on the symbol's position. A symbol without a footprint — every
 * atelier laid out before — keeps its model's size, its former scale factor and its place, to the millimetre.
 */
import type { Footprint, MachineDef } from '../types.js';
import { symbolScale, type ScaledMachineDef } from '../symbol-scale.js';
import { round, type FloorRect } from './geometry.js';

/** A model as built, neither scaled nor turned: its size on the floor and its centre, from its origin. */
export interface NativeSize {
  w: number;
  d: number;
  cx: number;
  cz: number;
}

export const FOOTPRINT_MIN = 0.5;
export const FOOTPRINT_MAX = 100;
/** A model over a whole metre by less than this keeps that metre (a handle, a skirting). */
const TOLERANCE = 0.06;

const wholeMetres = (v: number): number => Math.max(1, Math.ceil(v - TOLERANCE));

/** The standard footprint of a model. */
export function standardFootprint(native: Pick<NativeSize, 'w' | 'd'>): [number, number] {
  return [wholeMetres(native.w), wholeMetres(native.d)];
}

/** A typed footprint, within the bounds and to the centimetre; null when it is not one. */
export function ownFootprint(w: number, d: number): [number, number] | null {
  if (!(w > 0) || !(d > 0)) return null;
  const kept = (v: number): number => Math.round(Math.min(FOOTPRINT_MAX, Math.max(FOOTPRINT_MIN, v)) * 100) / 100;
  return [kept(w), kept(d)];
}

/** The size of a footprint for a model; undefined when the symbol has none, or one that cannot be read. */
function footprintSize(footprint: Footprint | undefined, native: NativeSize): [number, number] | undefined {
  if (footprint === 'standard') return standardFootprint(native);
  if (!Array.isArray(footprint)) return undefined;
  return ownFootprint(Number(footprint[0]), Number(footprint[1])) ?? undefined;
}

/** The scale the model is drawn at. */
export function modelScale(def: MachineDef, native: NativeSize): number {
  const size = footprintSize(def.footprint, native);
  if (!size || native.w <= 0 || native.d <= 0) return symbolScale(def as ScaledMachineDef);
  return Math.min(size[0] / native.w, size[1] / native.d);
}

/** From the symbol's position to the middle of its model, on the floor, for its rotation. */
function middleOffset(def: MachineDef, native: NativeSize): { x: number; z: number } {
  const s = modelScale(def, native);
  const a = ((def.rotationY ?? 0) * Math.PI) / 180;
  return {
    x: (native.cx * Math.cos(a) + native.cz * Math.sin(a)) * s,
    z: (-native.cx * Math.sin(a) + native.cz * Math.cos(a)) * s
  };
}

/** The rectangle of the floor a symbol takes. */
export function symbolRect(def: MachineDef, native: NativeSize): FloorRect {
  const angle = def.rotationY ?? 0;
  const size = footprintSize(def.footprint, native);
  if (size) return { x: def.x, z: def.z, w: size[0], d: size[1], angle };
  const s = modelScale(def, native);
  const off = middleOffset(def, native);
  return { x: round(def.x + off.x), z: round(def.z + off.z), w: round(native.w * s), d: round(native.d * s), angle };
}

/** The position of a symbol whose rectangle is centred there (the inverse of {@link symbolRect}). */
export function positionAt(def: MachineDef, native: NativeSize, centre: { x: number; z: number }): { x: number; z: number } {
  if (footprintSize(def.footprint, native)) return { x: round(centre.x), z: round(centre.z) };
  const off = middleOffset(def, native);
  return { x: round(centre.x - off.x), z: round(centre.z - off.z) };
}

/** Where the model's origin goes in the scene: with a footprint, so that its middle is on the symbol's position. */
export function modelOrigin(def: MachineDef, native: NativeSize): { x: number; z: number } {
  if (!footprintSize(def.footprint, native)) return { x: def.x, z: def.z };
  const off = middleOffset(def, native);
  return { x: def.x - off.x, z: def.z - off.z };
}

/** A symbol added to the atelier: to be placed, of the standard size unless it brings its own, bound to no marker. */
export function newSymbol(source: MachineDef, id: string, name: string): MachineDef {
  const def: ScaledMachineDef = { ...source, id, name, x: 0, z: 0, footprint: source.footprint ?? 'standard', toPlace: true };
  delete def.symbolScale;
  delete def.markerId;
  delete def.bubbleOffset;
  return def;
}
