// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** A user's own viewpoints and default page (#60). */
import { afterEach, describe, expect, it } from 'vitest';
import { settingsCache } from './settings-cache.js';
import type { Viewpoint } from './types.js';
import {
  OVERVIEW_PAGE,
  USER_VIEWS_SETTING,
  landingAtelier,
  loadEditPanel,
  loadUserViews,
  parseViewDisplay,
  saveDefaultPage,
  saveEditPanel,
  saveUserViews
} from './user-views.js';

const vp = (id: string): { id: string; name: string; pos: [number, number, number]; target: [number, number, number] } => ({
  id,
  name: id,
  pos: [1, 2, 3],
  target: [0, 0, 0]
});

describe("a user's own views", () => {
  afterEach(() => settingsCache.connect(null));

  it('are kept per atelier, with their default', () => {
    saveUserViews('a1', { viewpoints: [vp('v1'), { ...vp('v2'), mode: '2d' }], defaultViewpointId: 'v2' });
    saveUserViews('a2', { viewpoints: [vp('w')] });
    expect(loadUserViews('a1')).toEqual({ viewpoints: [vp('v1'), { ...vp('v2'), mode: '2d' }], defaultViewpointId: 'v2' });
    expect(loadUserViews('a2').viewpoints).toHaveLength(1);
    expect(loadUserViews('a3')).toEqual({ viewpoints: [] });
  });

  it('keep their filters, also when none was set', () => {
    const views: Viewpoint[] = [{ ...vp('v1'), filter: { Line: ['L3'] }, states: ['stop'] }, { ...vp('v2'), filter: {}, states: [] }];
    saveUserViews('a1', { viewpoints: views });
    expect(loadUserViews('a1').viewpoints).toEqual(views);
  });

  it('keep their display toggles, and only those', () => {
    const display = { roof: false, zones: true };
    // The toggles of the machines' bubbles, saved before they were gone, are dropped.
    const gone = { labels: true, alertOnly: false, bubblesOnHover: true };
    settingsCache.set(USER_VIEWS_SETTING, { ateliers: { a1: { viewpoints: [{ ...vp('v1'), display: { ...display, ...gone, other: true } }] } } });
    expect(loadUserViews('a1').viewpoints).toEqual([{ ...vp('v1'), display }]);
    expect(parseViewDisplay({ labels: 'yes', roof: true })).toEqual({ roof: true });
    expect(parseViewDisplay(null)).toEqual({});
  });

  it('drop garbage and a default that is not one of them', () => {
    settingsCache.set(USER_VIEWS_SETTING, { ateliers: { a1: { viewpoints: [vp('v1'), { id: 'x' }], defaultViewpointId: 'gone' } } });
    expect(loadUserViews('a1')).toEqual({ viewpoints: [vp('v1')] });
  });

  it('and the edit panel do not erase each other', () => {
    expect(loadEditPanel()).toEqual({ tab: 'atelier', side: 'right', width: 340, open: true });
    saveUserViews('a1', { viewpoints: [vp('v1')] });
    saveEditPanel({ tab: 'file', side: 'left', width: 400, open: false });
    saveDefaultPage('a1');
    expect(loadEditPanel()).toEqual({ tab: 'file', side: 'left', width: 400, open: false });
    expect(loadUserViews('a1').viewpoints).toHaveLength(1);
  });

  it('a malformed edit panel opens as the first time, its width within the bounds', () => {
    settingsCache.set(USER_VIEWS_SETTING, { editPanel: { tab: 'x', side: 3, width: 9000, open: 'no' } });
    expect(loadEditPanel()).toEqual({ tab: 'atelier', side: 'right', width: 520, open: true });
  });

  it("land on the user's page, else the public one, else the overview", () => {
    const ateliers = [{ id: 'a1' }, { id: 'a2', landing: true }];
    expect(landingAtelier(ateliers)).toBe('a2');
    saveDefaultPage('a1');
    expect(landingAtelier(ateliers)).toBe('a1');
    saveDefaultPage(OVERVIEW_PAGE);
    expect(landingAtelier(ateliers)).toBeUndefined();
    saveDefaultPage('deleted');
    expect(landingAtelier(ateliers)).toBe('a2');
    saveDefaultPage(undefined);
    expect(landingAtelier([{ id: 'a1' }])).toBeUndefined();
  });
});
