// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { clipProgress, clipProgresses, readValueAnimations, valueAnimationsOf, withClipDp, withValueAnimation } from './value-animations.js';

describe('value animations', () => {
  it('sets an animation from a value: min its first frame, max its last, out of them the nearest end', () => {
    const door = { min: 0, max: 100 };
    expect([-5, 0, 25, 100, 140].map((v) => clipProgress(door, v))).toEqual([0, 0, 0.25, 1, 1]);
  });

  it('plays it the other way when min is above max, and has no place without a value', () => {
    expect(clipProgress({ min: 90, max: 0 }, 30)).toBeCloseTo(2 / 3);
    expect(clipProgress({ min: 0, max: 100 }, undefined)).toBeNull();
    expect(clipProgress({ min: 0, max: 100 }, Number.NaN)).toBeNull();
    expect(clipProgress({ min: 5, max: 5 }, 4)).toBe(0);
    expect(clipProgress({ min: 5, max: 5 }, 5)).toBe(1);
  });

  it('keeps the settings by model and animation, and drops what is left empty', () => {
    const one = withValueAnimation({}, 'glb:four', 'door', { min: 0, max: 100 });
    expect(valueAnimationsOf(one, 'glb:four')).toEqual({ door: { min: 0, max: 100 } });
    expect(valueAnimationsOf(one, undefined)).toEqual({});
    expect(withValueAnimation(one, 'glb:four', 'door', undefined)).toEqual({});
  });

  it('reads the stored settings, what is out of shape left out', () => {
    expect(readValueAnimations({ a: { door: { min: 0, max: 90 }, bad: { min: 'x', max: 1 } }, b: 3 })).toEqual({ a: { door: { min: 0, max: 90 } } });
    expect(readValueAnimations(null)).toEqual({});
  });

  it('gives a machine the datapoint of an animation, or takes it away', () => {
    expect(withClipDp({}, 'door', ' Four1.porte ')).toEqual({ door: 'Four1.porte' });
    expect(withClipDp({ clipDps: { door: 'Four1.porte' } }, 'door', '')).toBeUndefined();
  });

  it('places every animation following a value, null while its value is unknown', () => {
    const at = clipProgresses({ door: { min: 0, max: 100 }, lift: { min: 0, max: 2 } }, { door: 50 });
    expect([...at]).toEqual([
      ['door', 0.5],
      ['lift', null]
    ]);
  });
});
