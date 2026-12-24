// @vitest-environment jsdom
// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// The symbol list grouped by zone: sections, counts, folds, the zone framed.
import type { LitElement } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MachineDef, Zone } from '../types.js';

vi.mock('@wincc-oa/wui-i18n-shared/localize-multilang.js', () => {
  const localize = (s: string | Record<string, string>): string => (typeof s === 'string' ? s : (s['en_US.utf8'] ?? ''));
  return { localize, localizeDir: localize };
});
vi.mock('@visuelconcept-winccoa/wui-kit/ui/wui-confirm-dialog.js', () => ({}));

await import('./mf-config-panel.js');

const zone = (id: string, x: number): Zone => ({ id, name: `Zone ${id}`, color: '#336699', x, z: 0, w: 10, d: 10 });
const machine = (id: string, x: number, state = 'ok'): MachineDef => ({ id, name: id, type: 'tour', x, z: 5, state });
const ZONES = [zone('a', 0), zone('b', 20), zone('c', 40)];
const MACHINES = [machine('M1', 5), machine('M2', 22, 'warn'), machine('M3', 24), machine('M4', 100)];

async function mount(props: object): Promise<{ root: ShadowRoot; el: LitElement; events: { type: string; detail: unknown }[] }> {
  const el = document.createElement('mf-config-panel') as LitElement;
  Object.assign(el, { machines: MACHINES, zones: ZONES, ...props });
  const events: { type: string; detail: unknown }[] = [];
  for (const type of ['wui:fold', 'wui:zone', 'wui:focus']) el.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent).detail }));
  document.body.append(el);
  await el.updateComplete;
  return { root: el.shadowRoot as ShadowRoot, el, events };
}

afterEach(() => document.body.replaceChildren());

describe('mf-config-panel by zone', () => {
  it('one section per zone holding a machine, then the machines in no zone, each with its counts', async () => {
    const { root } = await mount({});
    const names = [...root.querySelectorAll('.group-name')].map((e) => e.textContent);
    expect(names).toEqual(['Zone a', 'Zone b', 'Outside the zones']);
    const b = root.querySelectorAll('.group')[1];
    // The fault first, as the flat list sorts.
    expect([...b.querySelectorAll('.row-name')].map((e) => e.textContent)).toEqual(['M2', 'M3']);
    expect([...b.querySelectorAll('.count')].map((e) => e.className)).toEqual(['count count--fault', 'count count--production']);
  });

  it('a folded zone hides its rows; its header asks to unfold it, the frame button to frame it', async () => {
    const { root, el, events } = await mount({ folded: ['b'] });
    expect(root.querySelectorAll('.group')[1].querySelector('.row')).toBeNull();
    (root.querySelectorAll('.group-head')[1] as HTMLElement).click();
    expect(events.at(-1)).toEqual({ type: 'wui:fold', detail: { folded: [] } });
    (root.querySelectorAll('.group-head')[0].querySelector('ix-icon-button') as HTMLElement).click();
    expect(events.at(-1)).toEqual({ type: 'wui:zone', detail: { id: 'a' } });
    expect(events.filter((e) => e.type === 'wui:fold')).toHaveLength(1);
    // A search shows what it found, folded or not.
    Object.assign(el, { query: 'M3' });
    await el.updateComplete;
    expect([...root.querySelectorAll('.row-name')].map((e) => e.textContent)).toEqual(['M3']);
  });

  it('without zones, one flat list', async () => {
    const { root } = await mount({ zones: [] });
    expect(root.querySelector('.group')).toBeNull();
    expect(root.querySelectorAll('.row')).toHaveLength(4);
  });
});
