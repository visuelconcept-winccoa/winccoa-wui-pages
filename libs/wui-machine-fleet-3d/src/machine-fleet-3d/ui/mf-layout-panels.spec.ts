// @vitest-environment jsdom
// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// The Layout and Zones tabs: what they ask the atelier view for.
import type { LitElement } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MachineDef } from '../types.js';

vi.mock('@wincc-oa/wui-i18n-shared/localize-multilang.js', () => {
  const localize = (s: string | Record<string, string>): string => (typeof s === 'string' ? s : (s['en_US.utf8'] ?? ''));
  return { localize, localizeDir: localize };
});

await import('./mf-layout-panel.js');
await import('./mf-zones-panel.js');

const machine = (id: string, x: number, more: object = {}): MachineDef => ({ id, name: id, type: 'tour', x, z: 0, state: 'ok', ...more });

async function mount(tag: string, event: string, props: object): Promise<{ root: ShadowRoot; el: LitElement; asked: unknown[] }> {
  const el = document.createElement(tag) as LitElement;
  Object.assign(el, props);
  const asked: unknown[] = [];
  el.addEventListener(event, (e) => asked.push((e as CustomEvent).detail));
  document.body.append(el);
  await el.updateComplete;
  return { root: el.shadowRoot as ShadowRoot, el, asked };
}
const typed = (el: Element | null, detail: unknown): boolean | undefined => el?.dispatchEvent(new CustomEvent('valueChange', { detail }));

afterEach(() => document.body.replaceChildren());

describe('mf-layout-panel', () => {
  it('a symbol of the tray is taken with the pointer, or placed with Enter', async () => {
    const { root, asked } = await mount('mf-layout-panel', 'wui:layout', { toPlace: [machine('A', 0), machine('B', 0)] });
    const items = root.querySelectorAll('.tray .item');
    const down = new MouseEvent('pointerdown');
    items[1].dispatchEvent(down);
    items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(asked).toEqual([{ do: 'take', id: 'B', event: down }, { do: 'place', ids: ['A'] }]);
  });

  it('only offers what the selection allows', async () => {
    const off = async (selected: number): Promise<number> =>
      (await mount('mf-layout-panel', 'wui:layout', { selected })).root.querySelectorAll('.icons ix-icon-button[disabled]').length;
    // Six ways to line up take two symbols, the two ways to spread them take three.
    expect([await off(0), await off(1), await off(2), await off(3)]).toEqual([11, 8, 2, 0]);
  });

  it('tells a step that changes, and the overlaps', async () => {
    const { root, asked } = await mount('mf-layout-panel', 'wui:layout', { step: 1, overlaps: 2 });
    typed(root.querySelector('ix-select'), '1');
    typed(root.querySelector('ix-select'), '2');
    expect(asked).toEqual([{ do: 'step', step: 2 }]);
    expect(root.querySelector('[role=status]')?.textContent).toContain('2');
  });
});

describe('mf-zones-panel', () => {
  const zones = [
    { id: 'z1', name: 'Usinage', color: '#3b82f6', x: 0, z: -5, w: 10, d: 10 },
    { id: 'z2', name: 'Fours', color: '#10b981', x: 20, z: -5, w: 10, d: 10 }
  ];
  const props = { zones, machines: [machine('A', 2), machine('B', 4), machine('C', 15)], selected: 'z1' };

  it('counts the machines standing in each zone', async () => {
    const { root } = await mount('mf-zones-panel', 'wui:zones', props);
    expect([...root.querySelectorAll('.item__note')].map((e) => e.textContent)).toEqual(['2 machines', '0 machines']);
  });

  it('tells a free name and a size that can be, and nothing else', async () => {
    const { root, el, asked } = await mount('mf-zones-panel', 'wui:zones', props);
    typed(root.querySelector('ix-input'), 'fours');
    await el.updateComplete;
    expect(root.querySelector('ix-input')?.className).toBe('ix-invalid');
    typed(root.querySelector('ix-input'), 'Tournage');
    const width = root.querySelectorAll('ix-number-input')[2];
    typed(width, null);
    typed(width, 0);
    typed(width, 12);
    expect(asked).toEqual([
      { do: 'patch', id: 'z1', patch: { name: 'Tournage' } },
      { do: 'patch', id: 'z1', patch: { w: 12 } }
    ]);
  });

  it('converts at once the markers that have machines, the others being left to the user', async () => {
    const { root, asked } = await mount('mf-zones-panel', 'wui:zones', {
      markers: [{ id: 'k1', label: 'C7', x: 0, z: 0 }, { id: 'k2', label: 'Vide', x: 0, z: 0 }],
      machines: [machine('A', 2, { markerId: 'k1' })]
    });
    root.querySelector<HTMLElement>('.markers > ix-button')?.click();
    root.querySelectorAll<HTMLElement>('.markers li:last-of-type ix-icon-button')[1].click();
    expect(asked).toEqual([{ do: 'convert', markers: ['k1'] }, { do: 'drop-marker', id: 'k2' }]);
  });
});
