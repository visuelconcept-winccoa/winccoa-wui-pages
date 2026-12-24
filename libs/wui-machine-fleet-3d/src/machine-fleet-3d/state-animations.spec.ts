// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { chosenAnimations, modelRef, withAnimation } from './state-animations.js';

describe('animations by state', () => {
  it("a machine's model: its own, else its family's", () => {
    expect(modelRef({ type: 'glb', glbUrl: 'dp:a', familyGlbUrl: 'dp:f' })).toBe('dp:a');
    expect(modelRef({ type: 'tour', glbUrl: 'dp:a', familyGlbUrl: 'dp:f' })).toBe('dp:f');
    expect(modelRef({ type: 'billboard', familyGlbUrl: 'dp:f' })).toBeUndefined();
    expect(modelRef({ type: 'tour' })).toBeUndefined();
  });

  it('are kept by model and mapping; back to automatic leaves nothing behind', () => {
    const at = { ref: 'dp:a', mappingId: 'm1', state: 'warn' };
    const one = withAnimation({}, at, { clip: 'alarm' });
    const two = withAnimation(one, { ...at, mappingId: 'm2' }, { clip: '' });
    expect(chosenAnimations(two, 'dp:a', 'm1')).toEqual({ warn: { clip: 'alarm' } });
    expect(chosenAnimations(two, 'dp:b', 'm1')).toEqual({});
    expect(withAnimation(two, { ...at, mappingId: 'm2' }, undefined)).toEqual(one);
    expect(withAnimation(one, at, undefined)).toEqual({});
  });
});
