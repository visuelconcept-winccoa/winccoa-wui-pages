// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The marks on the floor of the machines in alert (`DisplayConfig.floorMarks`): which machines are marked, in which
 * colour, and since when — a mark that appears pulses a while, then stays still. Pure: scene/alert-marks.ts draws.
 */
import { DEFAULT_FLOOR_MARKS, isFaultState, isNormalState, type FloorMarks, type MachineState, type StateDef } from '../types.js';

/** Seconds a new mark pulses; then it stays still and the view draws on demand again. */
export const PULSE_SECONDS = 12;

/**
 * Whether a machine in a state is marked: `abnormal`, out of its mapping's normal state (`normal`; none set, out of
 * production); `faults`, in a fault. A machine not connected never is (it is shown apart), nor one in a state its
 * mapping does not know.
 */
export function isMarked(mode: FloorMarks | undefined, state: StateDef | undefined, offline: boolean, normal?: MachineState): boolean {
  const chosen = mode ?? DEFAULT_FLOOR_MARKS;
  if (chosen === 'off' || offline || !state) return false;
  return chosen === 'faults' ? isFaultState(state) : !isNormalState(state, normal);
}

/** When each mark appeared (seconds), by machine id: what it was for, and since when. */
export type MarkStarts = Map<string, { key: string; at: number }>;

/**
 * The starts of the marks shown now (`marked`: machine id → state key): a mark kept keeps its start, a new one (or one
 * for another state) starts now; `primed` false — the view just opened — none is new, none pulses.
 */
export function markStarts(before: MarkStarts, marked: ReadonlyMap<string, string>, now: number, primed: boolean): MarkStarts {
  const next: MarkStarts = new Map();
  for (const [id, key] of marked) {
    const was = before.get(id);
    next.set(id, was?.key === key ? was : { key, at: primed ? now : -Infinity });
  }
  return next;
}

/** Whether a mark started at `at` still pulses at `now`. */
export function pulsing(at: number, now: number): boolean {
  return now - at < PULSE_SECONDS;
}

/** Seconds of one breath of the marks of the machines in a fault: they breathe as long as the fault lasts. */
export const BREATH_PERIOD = 2;

/**
 * How bright a fault's mark is at `now` while it breathes, 0 (dimmest) to 1, a slow cosine of the clock — counted on the
 * CPU from a period's start, so a view left open for weeks breathes as smoothly as on its first day.
 */
export function breath(now: number): number {
  const phase = (((now % BREATH_PERIOD) + BREATH_PERIOD) % BREATH_PERIOD) / BREATH_PERIOD;
  return 0.5 + 0.5 * Math.cos(phase * 2 * Math.PI);
}
