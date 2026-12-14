// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { SITE_TYPE_FORM, siteTypeOptions, typeChoicePatch, typeChoiceValue } from './site-type-choice.js';

const POTENCE = { key: 'POTENCE', label: 'Potence de soudage', model: '/data/dashboard-wc/organisation/modeles/potence.glb' };
const FOUR = { key: 'FOUR', label: 'Four', model: '' };

describe('Type list of the symbol dialog (winccoa-fra-msp-stma#433)', () => {
  it('offers the site types, the symbol’s own first when the site no longer serves it', () => {
    expect(siteTypeOptions([POTENCE, FOUR, POTENCE])).toEqual([POTENCE, FOUR]);
    const old = { key: 'ANCIEN', label: 'Ancien', model: '' };
    expect(siteTypeOptions([POTENCE], old)).toEqual([old, POTENCE]);
    expect(siteTypeOptions([POTENCE], POTENCE)).toEqual([POTENCE]);
    expect(siteTypeOptions([], undefined)).toEqual([]);
  });

  it('shows the site type of a symbol, else its representation', () => {
    expect(typeChoiceValue({ type: 'cabinet', siteType: POTENCE })).toBe('site:POTENCE');
    expect(typeChoiceValue({ type: 'glb' })).toBe('glb');
  });

  it('a site type picked: the generic form with the type; a representation picked: the type removed', () => {
    expect(typeChoicePatch('site:POTENCE', [POTENCE, FOUR])).toEqual({ type: SITE_TYPE_FORM, siteType: POTENCE });
    expect(typeChoicePatch('site:INCONNU', [POTENCE])).toEqual({});
    const patch = typeChoicePatch('robot', [POTENCE]);
    expect(patch.type).toBe('robot');
    expect('siteType' in patch && patch.siteType === undefined).toBe(true);
  });
});
