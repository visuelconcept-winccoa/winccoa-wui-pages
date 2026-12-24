// @vitest-environment jsdom
// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// The state mappings dialog opens on the mapping of the machine, and tells how many machines each drives.
import type { LitElement } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { StateMapping } from '../types.js';

vi.mock('@wincc-oa/wui-i18n-shared/localize-multilang.js', () => {
  const localize = (s: string | Record<string, string>): string => (typeof s === 'string' ? s : (s['en_US.utf8'] ?? ''));
  return { localize, localizeDir: localize };
});

await import('./mf-state-mapping-dialog.js');

const STANDARD: StateMapping = { id: 'default', name: 'Standard', fallback: 'ok', rules: [] };
const MES: StateMapping = {
  id: 'mes',
  name: 'MES',
  fallback: 'production',
  rules: [],
  states: [{ key: 'production', label: 'Production', color: '#3d7023', running: true }]
};

async function mount(props: object): Promise<ShadowRoot> {
  const el = document.createElement('mf-state-mapping-dialog') as LitElement;
  Object.assign(el, { mappings: [STANDARD, MES], ...props });
  document.body.append(el);
  await el.updateComplete;
  return el.shadowRoot as ShadowRoot;
}

const selectorValue = (root: ShadowRoot): unknown => (root.querySelector('.selector ix-select') as unknown as { value: unknown }).value;

afterEach(() => document.body.replaceChildren());

describe('mf-state-mapping-dialog', () => {
  it('opens on the mapping it is given, not the first', async () => {
    expect(selectorValue(await mount({ initialId: 'mes' }))).toBe('mes');
  });

  it('opens on the first when the mapping given is none or unknown', async () => {
    expect(selectorValue(await mount({}))).toBe('default');
    document.body.replaceChildren();
    expect(selectorValue(await mount({ initialId: 'gone' }))).toBe('default');
  });

  it('tells how many machines each mapping drives', async () => {
    const root = await mount({ usage: { mes: 53 } });
    const labels = [...root.querySelectorAll('.selector ix-select-item')].map((i) => i.getAttribute('label'));
    expect(labels).toEqual(['Standard — no machine', 'MES — 53 machines']);
  });
});
