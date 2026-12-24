// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { BREATH_PERIOD, PULSE_SECONDS, breath, isMarked, markStarts, pulsing, type MarkStarts } from './floor-marks.js';
import type { StateDef } from '../types.js';

const RUN: StateDef = { key: 'run', label: 'Production', color: '#0f0', running: true };
const WARN: StateDef = { key: 'warn', label: 'Défaut', color: '#f00' };
const BREAKDOWN: StateDef = { key: 'breakdown', label: 'Panne', color: '#f80', fault: true };
const SETUP: StateDef = { key: 'setup', label: 'Réglage', color: '#ff0' };

describe('floor marks', () => {
  it('marks by default every machine out of production, the faults only with faults, none with off', () => {
    expect([RUN, WARN, BREAKDOWN, SETUP].map((s) => isMarked(undefined, s, false))).toEqual([false, true, true, true]);
    expect([RUN, WARN, BREAKDOWN, SETUP].map((s) => isMarked('faults', s, false))).toEqual([false, true, true, false]);
    expect([RUN, WARN, BREAKDOWN, SETUP].map((s) => isMarked('off', s, false))).toEqual([false, false, false, false]);
  });

  it('marks every machine out of the normal state its mapping sets, producing or not', () => {
    // The normal state is setting up: a machine producing is out of it, one setting up is not.
    expect([RUN, WARN, BREAKDOWN, SETUP].map((s) => isMarked('abnormal', s, false, 'setup'))).toEqual([true, true, true, false]);
    // The faults only: the normal state does not matter.
    expect(isMarked('faults', SETUP, false, 'run')).toBe(false);
  });

  it('never marks a machine not connected, nor one in an unknown state', () => {
    expect(isMarked('abnormal', WARN, true)).toBe(false);
    expect(isMarked('abnormal', undefined, false)).toBe(false);
  });

  it('keeps the start of a mark still for the same state, starts it again for another one', () => {
    const before: MarkStarts = new Map([
      ['m1', { key: 'warn', at: 10 }],
      ['m2', { key: 'warn', at: 10 }],
      ['m3', { key: 'warn', at: 10 }]
    ]);
    const next = markStarts(before, new Map([['m1', 'warn'], ['m2', 'breakdown'], ['m4', 'warn']]), 50, true);
    expect([...next]).toEqual([
      ['m1', { key: 'warn', at: 10 }],
      ['m2', { key: 'breakdown', at: 50 }],
      ['m4', { key: 'warn', at: 50 }]
    ]);
  });

  it('starts no mark as new while the view opens: none pulses', () => {
    const next = markStarts(new Map(), new Map([['m1', 'warn']]), 2, false);
    expect(pulsing(next.get('m1')?.at ?? 0, 2)).toBe(false);
  });

  it('pulses a new mark for a while only', () => {
    expect(pulsing(100, 100 + PULSE_SECONDS - 0.1)).toBe(true);
    expect(pulsing(100, 100 + PULSE_SECONDS)).toBe(false);
  });

  it('a fault breathes from bright to dim and back, every period, whatever the clock', () => {
    expect(breath(0)).toBeCloseTo(1);
    expect(breath(BREATH_PERIOD / 2)).toBeCloseTo(0);
    expect(breath(1e6 * BREATH_PERIOD + BREATH_PERIOD / 4)).toBeCloseTo(0.5);
    expect(breath(-BREATH_PERIOD / 2)).toBeCloseTo(0);
  });
});
