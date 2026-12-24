// @vitest-environment jsdom
// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// The panel of the edit mode: its tabs, what it tells the atelier view, and what it keeps quiet about.
import type { LitElement } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MachineDef } from '../types.js';

// English, whatever the shell's language service (none in a test).
vi.mock('@wincc-oa/wui-i18n-shared/localize-multilang.js', () => {
  const localize = (s: string | Record<string, string>): string => (typeof s === 'string' ? s : (s['en_US.utf8'] ?? ''));
  return { localize, localizeDir: localize };
});
vi.mock('./mf-machine-dialog.js', () => ({ MACHINE_TYPES: ['four', 'tour'] }));

await import('./mf-edit-panel.js');

const machine: MachineDef = { id: 'm1', name: 'Tour 1', type: 'tour', x: 0, z: 0, state: 'ok' };
const prefs = { tab: 'symbol', side: 'right', width: 340, open: true };

async function mount(props: object): Promise<{ el: LitElement; told: [string, unknown][] }> {
  const el = document.createElement('mf-edit-panel') as LitElement;
  Object.assign(el, { prefs, machines: [machine, { ...machine, id: 'm2', name: 'Four 2' }] }, props);
  const told: [string, unknown][] = [];
  for (const type of ['panel', 'rename', 'building', 'symbol-patch', 'symbol-dialog', 'command', 'animation', 'try', 'floor-curtain']) {
    el.addEventListener(`wui:${type}`, (e) => told.push([type, (e as CustomEvent).detail]));
  }
  document.body.append(el);
  await el.updateComplete;
  return { el, told };
}

const field = async (el: LitElement, form: string, selector: string): Promise<HTMLElement> => {
  const inner = el.shadowRoot?.querySelector(form) as LitElement;
  await inner.updateComplete;
  return inner.shadowRoot?.querySelector(selector) as HTMLElement;
};
const typed = (el: HTMLElement, detail: unknown): boolean => el.dispatchEvent(new CustomEvent('valueChange', { detail }));

describe('mf-edit-panel', () => {
  afterEach(() => document.body.replaceChildren());

  it('a tab opens itself; the open one closes the panel', async () => {
    const { el, told } = await mount({});
    const tabs = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('[role=tab]') ?? [])];
    expect(tabs).toHaveLength(7);
    tabs[6].click();
    tabs[0].click();
    expect(told).toEqual([
      ['panel', { prefs: { ...prefs, tab: 'file' }, done: true }],
      ['panel', { prefs: { ...prefs, open: false }, done: true }]
    ]);
  });

  it('asks for a symbol when none is selected', async () => {
    const { el } = await mount({ machine: null });
    expect(el.shadowRoot?.querySelector('mf-symbol-form')).toBeNull();
    expect(el.shadowRoot?.textContent).toContain('Click a symbol');
  });

  it('tells a name only when it is free, and nothing when a field announces its own value', async () => {
    const { el, told } = await mount({ machine });
    const name = await field(el, 'mf-symbol-form', 'ix-input');
    typed(name, 'Tour 1');
    typed(name, 'four 2');
    typed(name, '');
    expect(told).toEqual([]);
    typed(name, 'Tour 9');
    expect(told).toEqual([['symbol-patch', { name: 'Tour 9' }]]);
  });

  it('an emptied size leaves the symbol as it is', async () => {
    const { el, told } = await mount({ machine: { ...machine, footprint: [4, 3] } });
    const width = await field(el, 'mf-symbol-form[fields=place]', '.grid2 ~ .grid2 ix-number-input');
    typed(width, null);
    typed(width, 4);
    typed(width, 0);
    expect(told).toEqual([]);
    typed(width, 6);
    expect(told).toEqual([['symbol-patch', { footprint: [6, 3] }]]);
  });

  it('gives the size of its choice to a symbol laid out before the grid', async () => {
    const { el, told } = await mount({ machine, standardSize: [13, 3], size: [13.02, 2.6] });
    const size = await field(el, 'mf-symbol-form[fields=place]', 'ix-select');
    expect((size as HTMLElement & { value: string }).value).toBe('model');
    typed(size, 'own');
    typed(size, 'standard');
    expect(told).toEqual([['symbol-patch', { footprint: [13.02, 2.6] }], ['symbol-patch', { footprint: 'standard' }]]);
  });

  it('tells the position from the corner of the zone the symbol stands in', async () => {
    const zones = [{ id: 'z', name: 'Usinage', color: '#3b82f6', x: -10, z: -6, w: 20, d: 12 }];
    const { el, told } = await mount({ machine, zones });
    const x = await field(el, 'mf-symbol-form[fields=place]', 'ix-number-input');
    expect((x as HTMLElement & { value: number }).value).toBe(10);
    typed(x, 12.5);
    expect(told).toEqual([['symbol-patch', { x: 2.5 }]]);
  });

  it('keeps the width within its bounds', async () => {
    const { el, told } = await mount({ prefs: { ...prefs, width: 510 } });
    el.shadowRoot?.querySelector('.edge')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(told).toEqual([['panel', { prefs: { ...prefs, width: 520 }, done: true }]]);
  });

  it("gives a state one of the model's animations; an unknown one shows as automatic", async () => {
    const states = [
      { key: 'ok', label: 'Run', color: '#0f0', running: true },
      { key: 'maint', label: 'Maint', color: '#00f' }
    ];
    const animations = { clips: ['mf-run', 'hood'], states, chosen: { ok: { clip: 'gone' }, maint: { clip: 'hood' } }, trying: null, ranges: {}, clipDps: {}, clipValues: {}, tryingValue: null };
    const { el, told } = await mount({ machine, animations });
    const table = el.shadowRoot?.querySelector('mf-state-animations') as LitElement;
    await table.updateComplete;
    const selects = [...(table.shadowRoot?.querySelectorAll<HTMLElement & { value: string }>('ix-select') ?? [])];
    expect(selects.map((s) => s.value)).toEqual(['auto', 'clip:hood']);
    typed(selects[0], 'held');
    typed(selects[1], 'auto');
    table.shadowRoot?.querySelector('ix-checkbox')?.dispatchEvent(new CustomEvent('checkedChange', { detail: true }));
    expect(told).toEqual([
      ['animation', { state: 'ok', animation: { clip: '' } }],
      ['animation', { state: 'maint', animation: undefined }],
      ['animation', { state: 'maint', animation: { clip: 'hood', once: true } }]
    ]);
  });

  it('tells the changed property of the building alone', async () => {
    const building = { length: 60, width: 40, height: 10, bays: 2, roofType: 'flat', colStep: 10, floorType: 'concrete' };
    const { el, told } = await mount({ prefs: { ...prefs, tab: 'atelier' }, building });
    typed(await field(el, 'mf-building-form', 'ix-slider'), 80);
    expect(told).toEqual([['building', { length: 80 }]]);
  });

  it('turns the curtain of light off and on, and not without marks', async () => {
    const { el, told } = await mount({ prefs: { ...prefs, tab: 'display' } });
    const toggle = el.shadowRoot?.querySelector('ix-toggle') as HTMLElement;
    toggle.dispatchEvent(new CustomEvent('checkedChange', { detail: false }));
    toggle.dispatchEvent(new CustomEvent('checkedChange', { detail: true }));
    expect(told).toEqual([['floor-curtain', false]]);
    Object.assign(el, { floorMarks: 'off' });
    await el.updateComplete;
    expect(toggle.hasAttribute('disabled')).toBe(true);
  });
});
