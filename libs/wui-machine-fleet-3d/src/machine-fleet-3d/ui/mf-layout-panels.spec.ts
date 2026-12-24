// @vitest-environment jsdom
// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// The Layout and Zones tabs, and the model box and the animations following a value of the Symbol tab: what they ask the atelier view for.
import type { LitElement } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MachineDef } from '../types.js';

vi.mock('@wincc-oa/wui-i18n-shared/localize-multilang.js', () => {
  const localize = (s: string | Record<string, string>): string => (typeof s === 'string' ? s : (s['en_US.utf8'] ?? ''));
  return { localize, localizeDir: localize };
});

await import('./mf-layout-panel.js');
await import('./mf-zones-panel.js');
await import('./mf-model-box.js');
await import('./mf-value-animations.js');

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

  it('shows a size typed over another zone as typed, marked invalid, and lets the typing go on', async () => {
    const { root, el, asked } = await mount('mf-zones-panel', 'wui:zones', { ...props, draft: { ...zones[0], w: 25 } });
    const fields = [...root.querySelectorAll<HTMLElement & { value: number }>('ix-number-input')];
    expect(fields.map((f) => [f.value, f.className])).toEqual([[0, 'ix-invalid'], [-5, 'ix-invalid'], [25, 'ix-invalid'], [10, 'ix-invalid']]);
    expect(root.querySelector('.alert')).not.toBeNull();
    typed(fields[2], 18);
    expect(asked).toEqual([{ do: 'patch', id: 'z1', patch: { w: 18 } }]);
    Object.assign(el, { draft: null });
    await el.updateComplete;
    expect(root.querySelector('.alert')).toBeNull();
    expect(fields[2].value).toBe(10);
  });
});

describe('mf-model-box', () => {
  const box = { w: 4.8, d: 3.4, h: 2.4, x: -0.7 };

  it('says where the box comes from and tells a size typed, for the model', async () => {
    const { root, asked } = await mount('mf-model-box', 'wui:model-box', { info: { box, source: 'glb' } });
    expect(root.querySelectorAll('.hint')[1]?.textContent).toBe('The model’s mf-footprint object');
    const fields = root.querySelectorAll('ix-number-input');
    expect([...fields].map((f) => (f as HTMLElement & { value: number }).value)).toEqual([4.8, 3.4, 2.4, -0.7, 0]);
    expect(root.querySelector('ix-button')).toBeNull();
    typed(fields[0], null);
    typed(fields[0], 0);
    typed(fields[0], 5);
    typed(fields[4], 0.25);
    expect(asked).toEqual([
      { w: 5, d: 3.4, h: 2.4, x: -0.7 },
      { w: 4.8, d: 3.4, h: 2.4, x: -0.7, z: 0.25 }
    ]);
  });

  it('gives the model its own box back once the atelier set one', async () => {
    const { root, asked } = await mount('mf-model-box', 'wui:model-box', { info: { box, source: 'atelier' } });
    root.querySelector<HTMLElement>('ix-button')?.click();
    expect(asked).toEqual([null]);
  });
});

describe('mf-value-animations', () => {
  const props = { clips: ['door', 'mf-run'], ranges: { door: { min: 0, max: 100 } }, dps: { door: 'Four1.Porte' }, values: { door: 50 } };

  it('shows each animation following a value, and offers the others', async () => {
    const { root } = await mount('mf-value-animations', 'wui:value-animation', props);
    expect([...root.querySelectorAll('.clip b')].map((b) => b.textContent)).toEqual(['door']);
    expect((root.querySelector('mf-dp-field') as HTMLElement & { value: string }).value).toBe('Four1.Porte');
    expect([...root.querySelectorAll('ix-select-item')].map((i) => i.getAttribute('value'))).toEqual(['mf-run']);
    // Where the value sets it: half way.
    expect((root.querySelector('ix-slider') as HTMLElement & { value: number }).value).toBe(50);
  });

  it('tells a range typed, an animation added or given back to the states, a datapoint and a try', async () => {
    const { root, el, asked } = await mount('mf-value-animations', 'wui:value-animation', props);
    const tried: unknown[] = [];
    const dps: unknown[] = [];
    el.addEventListener('wui:try-value', (e) => tried.push((e as CustomEvent).detail));
    el.addEventListener('wui:clip-dp', (e) => dps.push((e as CustomEvent).detail));
    const [min, max] = root.querySelectorAll('ix-number-input');
    typed(max, 100);
    typed(max, 90);
    typed(min, null);
    typed(root.querySelector('ix-select'), 'mf-run');
    root.querySelector<HTMLElement>('.head ix-icon-button')?.click();
    root.querySelector('mf-dp-field')?.dispatchEvent(new CustomEvent('wui:change', { detail: { value: 'Four2.Porte' } }));
    typed(root.querySelector('ix-slider'), 50);
    typed(root.querySelector('ix-slider'), 80);
    expect(asked).toEqual([
      { clip: 'door', range: { min: 0, max: 90 } },
      { clip: 'mf-run', range: { min: 0, max: 100 } },
      { clip: 'door' }
    ]);
    expect(dps).toEqual([{ clip: 'door', dp: 'Four2.Porte' }]);
    expect(tried).toEqual([{ clip: 'door', progress: 0.8 }]);
  });
});
