// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The animations of the atelier's GLB models that follow a value (`Atelier.valueAnimations`, position mode): where a
 * value sets an animation, and the settings read and changed from the edit panel. Pure; scene/model-instance.ts poses.
 */
import type { MachineDef, ValueAnimation, ValueAnimations } from './types.js';

/** The range a new animation following a value starts with: a percentage. */
export const DEFAULT_VALUE_RANGE: Readonly<ValueAnimation> = Object.freeze({ min: 0, max: 100 });

/**
 * Where an animation is (0: its first frame, 1: its last) for a value: `min` → 0, `max` → 1, out of them the nearest
 * end; `min` above `max` the other way. `null` while there is no value (not a number, or none yet).
 */
export function clipProgress(range: ValueAnimation, value: number | undefined): number | null {
  if (value === undefined || !Number.isFinite(value)) return null;
  if (range.max === range.min) return value >= range.max ? 1 : 0;
  return Math.min(1, Math.max(0, (value - range.min) / (range.max - range.min)));
}

/** The animations of a model that follow a value, by name; empty when none does. */
export function valueAnimationsOf(all: ValueAnimations, ref: string | undefined): Record<string, ValueAnimation> {
  return (ref && all[ref]) || {};
}

/** The same with one animation of a model following a value, or no longer (`undefined`); what is left empty goes. */
export function withValueAnimation(all: ValueAnimations, ref: string, clip: string, range: ValueAnimation | undefined): ValueAnimations {
  const clips = { ...all[ref] };
  if (range) clips[clip] = { min: range.min, max: range.max };
  else delete clips[clip];
  const next = { ...all, [ref]: clips };
  if (Object.keys(clips).length === 0) delete next[ref];
  return next;
}

/** The settings as stored, what is out of shape left out. */
export function readValueAnimations(raw: unknown): ValueAnimations {
  const out: ValueAnimations = {};
  if (!isRecord(raw)) return out;
  for (const [ref, clips] of Object.entries(raw)) {
    if (!isRecord(clips)) continue;
    for (const [clip, range] of Object.entries(clips)) {
      if (!isRecord(range) || !Number.isFinite(range['min']) || !Number.isFinite(range['max'])) continue;
      out[ref] = { ...out[ref], [clip]: { min: Number(range['min']), max: Number(range['max']) } };
    }
  }
  return out;
}

/** A machine's datapoints of the animations following a value, with one changed (`''`: none); undefined when empty. */
export function withClipDp(m: Pick<MachineDef, 'clipDps'>, clip: string, dp: string): Record<string, string> | undefined {
  const next = { ...m.clipDps };
  const trimmed = dp.trim();
  if (trimmed) next[clip] = trimmed;
  else delete next[clip];
  return Object.keys(next).length > 0 ? next : undefined;
}

/**
 * Where each animation of a machine's model following a value is, from the machine's live values: every one of them,
 * `null` while its value is not known (the model shows as built).
 */
export function clipProgresses(ranges: Record<string, ValueAnimation>, values: Readonly<Record<string, number>> | undefined): Map<string, number | null> {
  return new Map(Object.entries(ranges).map(([clip, range]) => [clip, clipProgress(range, values?.[clip])]));
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
