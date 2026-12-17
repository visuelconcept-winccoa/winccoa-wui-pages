// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** A line value translated through a table: the contract of the article in production (winccoa-fra-msp-stma#373). */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { isTranslated, lineDps, lineTable, lookupValue, segmentValue, translatedValue } from './lookup.js';

const require = createRequire(import.meta.url);
// The MSP article catalogue of a real project (23/11/2026) and the contract the former supervision manager
// organisation_sync derived for every article (its function contractOf, 2.2.0), the reference.
const ref = require('./lookup.cases.json') as { articles: string; specifications: string; field: string; expected: Record<string, string> };
const CONTRACT = { dp: 'stma/articles.', key: 'id', field: ref.field };

describe('line value translated through a table', () => {
  it('gives the contract the 2.2.0 supervision gave, for every article of a real catalogue', () => {
    const articles = Object.keys(ref.expected);
    expect(articles.length).toBeGreaterThan(50);
    for (const a of articles) expect(lookupValue(a, ref.articles, CONTRACT), a).toBe(ref.expected[a]);
  });

  it('is empty for an unknown or empty article, a missing field, or no table', () => {
    expect(lookupValue('SM-XX-INCONNU', ref.articles, CONTRACT)).toBe('');
    expect(lookupValue('', ref.articles, CONTRACT)).toBe('');
    expect(lookupValue(null, ref.articles, CONTRACT)).toBe('');
    expect(lookupValue(Object.keys(ref.expected)[0], ref.articles, { ...CONTRACT, field: 'absent' })).toBe('');
    expect(lookupValue(Object.keys(ref.expected)[0], '', CONTRACT)).toBe('');
    expect(lookupValue(Object.keys(ref.expected)[0], 'pas du json', CONTRACT)).toBe('');
    expect(lookupValue('A', ref.articles, undefined)).toBe('');
  });

  it('reads the table as received (text, array, or a one-value list) and the value trimmed', () => {
    const table = [{ id: 'A', c: 'X' }, { code: 'B', c: 'Y' }];
    expect(lookupValue(' A ', JSON.stringify(table), { dp: 't', field: 'c' })).toBe('X');
    expect(lookupValue('A', table, { dp: 't', field: 'c' })).toBe('X');
    expect(lookupValue(['A'], [JSON.stringify(table)], { dp: 't', field: 'c' })).toBe('X');
    expect(lookupValue('B', table, { dp: 't', key: 'code', field: 'c' })).toBe('Y');
  });

  it('needs the line datapoint and the table datapoint', () => {
    expect(lineDps({ dp: 'WC.Context.Article', lookup: CONTRACT })).toEqual(['WC.Context.Article', 'stma/articles.']);
    expect(lineDps({ dp: 'P.Value' })).toEqual(['P.Value']);
    expect(lineDps({})).toEqual([]);
    expect(lineTable({ lookup: CONTRACT })).toBe('stma/articles.');
    expect(lineTable({ lookup: { dp: ' ', field: 'c' } })).toBeUndefined();
    expect(lineTable({})).toBeUndefined();
  });
});

/** The contract read in the article's identifier, without the catalogue (winccoa-wui-pages#107). */
describe('line value shown through a segment', () => {
  const SEGMENT = { separator: '-', index: 1 };

  it('gives the contract the catalogue gives, for every article of a real catalogue', () => {
    const known = Object.keys(ref.expected).filter((a) => ref.expected[a] !== '');
    expect(known.length).toBeGreaterThan(50);
    for (const a of known) expect(segmentValue(a, SEGMENT), a).toBe(lookupValue(a, ref.articles, CONTRACT));
  });

  it('still gives a contract for an article absent from the catalogue, where the table gives none', () => {
    expect(lookupValue('SM-XX-INCONNU', ref.articles, CONTRACT)).toBe('');
    expect(segmentValue('SM-XX-INCONNU', SEGMENT)).toBe('XX');
  });

  it('is empty for an empty value, a missing segment or an invalid segment', () => {
    expect(segmentValue('', SEGMENT)).toBe('');
    expect(segmentValue(null, SEGMENT)).toBe('');
    expect(segmentValue('SM', SEGMENT)).toBe('');
    expect(segmentValue('SM-E2', { separator: '-', index: 5 })).toBe('');
    expect(segmentValue('SM-E2', { separator: '', index: 1 })).toBe('');
    expect(segmentValue('SM-E2', { separator: '-', index: -1 })).toBe('');
    expect(segmentValue('SM-E2', { separator: '-', index: 0.5 })).toBe('');
    expect(segmentValue('SM-E2', undefined)).toBe('');
  });

  it('reads the value as received (a one-value list) and trims it and the segment', () => {
    expect(segmentValue([' SM-E2-CR '], SEGMENT)).toBe('E2');
    expect(segmentValue('SM- E2 -CR', SEGMENT)).toBe('E2');
    expect(segmentValue('A/B/C', { separator: '/', index: 2 })).toBe('C');
    expect(segmentValue('SM-E2-CR-ANTR', { separator: '-', index: 0 })).toBe('SM');
  });

  it('replaces the table: a line with a segment follows none', () => {
    const line = { dp: 'WC.Context.Article', lookup: CONTRACT, segment: SEGMENT };
    expect(lineTable(line)).toBeUndefined();
    expect(lineDps(line)).toEqual(['WC.Context.Article']);
    expect(translatedValue('SM-E2-CR-ANTR', line, undefined)).toBe('E2');
  });

  it('tells a translated line from a line shown as its own value', () => {
    expect(isTranslated({ segment: SEGMENT })).toBe(true);
    expect(isTranslated({ lookup: CONTRACT })).toBe(true);
    expect(isTranslated({})).toBe(false);
    expect(translatedValue('SM-E2-CR-ANTR', { lookup: CONTRACT }, ref.articles)).toBe('E2');
    expect(translatedValue('SM-E2-CR-ANTR', {}, ref.articles)).toBeUndefined();
  });
});
