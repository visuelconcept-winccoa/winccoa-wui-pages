// @vitest-environment jsdom
// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// <mf-atelier-overview> with the live datapoint API scripted: the values received are shown at most 5 times a second,
// in one render, and only a reference's value changes what is followed (thousands of machines: each value used to
// render every card and recompute every subscription, and the page no longer answered — opening an atelier was aborted).

import { BehaviorSubject, type Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const live = vi.hoisted(() => ({ connects: [] as { dps: string[]; feed: unknown; closed: boolean }[] }));

vi.mock('@etm-professional-control/oa-rx-js-api', () => ({ OaRxJsApi: class {} }));
vi.mock('tsyringe', async () => {
  const { Subject: S, Observable: O } = await import('rxjs');
  return {
    container: {
      resolve: () => ({
        dpConnect: (dpName: string | string[]) => {
          const record = { dps: Array.isArray(dpName) ? dpName : [dpName], feed: new S(), closed: false };
          live.connects.push(record);
          return new O((subscriber) => {
            const sub = record.feed.subscribe(subscriber);
            return () => {
              sub.unsubscribe();
              record.closed = true;
            };
          });
        }
      })
    }
  };
});
// iX's stylesheet is loaded as an inline CSS module, which the test environment does not resolve: no style needed.
vi.mock('@wincc-oa/wui-shared/styles/ix-core.js', async () => {
  const { css } = await import('lit');
  return { IXCoreStyles: css`` };
});
vi.mock('@visuelconcept-winccoa/wui-kit/data/app-security.js', () => ({
  hasRole$: () => new BehaviorSubject(true)
}));
// English, whatever the shell's language service (none in a test).
vi.mock('@wincc-oa/wui-i18n-shared/localize-multilang.js', () => {
  const localize = (s: string | Record<string, string>): string => (typeof s === 'string' ? s : (s['en_US.utf8'] ?? ''));
  return { localize, localizeDir: localize };
});
// The user's settings: none to load (no session), the cache itself as it is.
vi.mock('@visuelconcept-winccoa/wui-fleet-core/settings-cache.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('@visuelconcept-winccoa/wui-fleet-core/settings-cache.js')>();
  original.settingsCache.watch = () => ({ unsubscribe: () => undefined }) as ReturnType<typeof original.settingsCache.watch>;
  return original;
});
vi.mock('@visuelconcept-winccoa/wui-fleet-core/fleet-settings-service.js', () => ({}));
vi.mock('../settings-pages.js', () => ({ loadSettingsPages: async () => [] }));
// The dialogs and the assistant of the overview: not part of what is measured here.
vi.mock('./mf-ai-prompt.js', () => ({}));
vi.mock('./mf-atelier-create-dialog.js', () => ({}));
vi.mock('./mf-filter-bar.js', () => ({}));
vi.mock('./mf-graphics-catalog.js', () => ({}));

import { DEMO_ATELIER } from '@visuelconcept-winccoa/wui-fleet-core/data/demo-layout.js';
import type { Atelier } from '../types.js';
import './mf-atelier-overview.js';

/** The element as the test reaches it: its public inputs, and the live states and render it measures. */
type Overview = HTMLElement & {
  ateliers: Atelier[];
  updateComplete: Promise<boolean>;
  liveStates: Map<string, unknown>;
  render: () => unknown;
};

/** An atelier of `count` machines, each with its own state datapoint (`M<i>.state`), and its extra machines. */
function atelier(count: number, extra: Atelier['machines'] = []): Atelier {
  const base = structuredClone(DEMO_ATELIER) as Atelier;
  const model = base.machines[0];
  const machines = Array.from({ length: count }, (_, i) => ({
    ...model,
    id: `m${i}`,
    stateDp: `M${i}.state`,
    stopCauseDp: undefined,
    stopCauseDps: undefined,
    inputDps: undefined,
    declaredState: undefined,
    refDps: undefined
  }));
  return { ...base, id: 'a1', machines: [...machines, ...extra] };
}

const feed = (dps: string[]): Subject<unknown> => {
  const record = live.connects.find((c) => !c.closed && dps.every((dp) => c.dps.includes(dp)));
  if (!record) throw new Error(`no dpConnect open for ${dps.join(', ')}`);
  return record.feed as Subject<unknown>;
};

async function mount(a: Atelier): Promise<Overview> {
  const el = document.createElement('mf-atelier-overview') as Overview;
  el.ateliers = [a];
  document.body.append(el);
  await el.updateComplete;
  return el;
}

beforeEach(() => {
  vi.useFakeTimers();
  live.connects.length = 0;
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('mf-atelier-overview live states', () => {
  it('shows the values received at most every 200 ms, in one render', async () => {
    const el = await mount(atelier(50));
    expect(live.connects.filter((c) => !c.closed)).toHaveLength(50);
    const render = vi.spyOn(el, 'render');
    for (let i = 0; i < 50; i += 1) feed([`M${i}.state`]).next({ dp: [`M${i}.state`], value: [1] });
    await el.updateComplete;
    expect(el.liveStates.size).toBe(0);
    expect(render).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    await el.updateComplete;
    expect(el.liveStates.size).toBe(50);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('a value that is no reference does not recompute what is followed', async () => {
    const el = await mount(atelier(20));
    const opened = live.connects.length;
    // What every machine follows, recomputed: once per value received, before (thousands of machines).
    const watch = vi.spyOn(el as unknown as { watchStates: () => void }, 'watchStates');
    for (let round = 0; round < 3; round += 1) {
      for (let i = 0; i < 20; i += 1) feed([`M${i}.state`]).next({ dp: [`M${i}.state`], value: [round] });
      await vi.advanceTimersByTimeAsync(200);
      await el.updateComplete;
    }
    expect(watch).not.toHaveBeenCalled();
    expect(live.connects.length).toBe(opened);
    expect(live.connects.every((c) => !c.closed)).toBe(true);
  });

  it("a reference's value opens its machine, and a new value of it follows the datapoint it names now", async () => {
    const reassigned = {
      ...structuredClone(DEMO_ATELIER.machines[0]),
      id: 'ref',
      stateDp: '{wc}.state',
      stopCauseDp: undefined,
      stopCauseDps: undefined,
      inputDps: undefined,
      declaredState: undefined,
      refDps: { wc: 'Station.wc' }
    };
    const el = await mount(atelier(0, [reassigned]));
    // The reference alone at first: its machine waits for its value.
    expect(live.connects.map((c) => c.dps)).toEqual([['Station.wc']]);
    feed(['Station.wc']).next({ dp: ['Station.wc'], value: ['Line1'] });
    await vi.advanceTimersByTimeAsync(200);
    await el.updateComplete;
    expect(live.connects.filter((c) => !c.closed).map((c) => c.dps)).toContainEqual(['Line1.state']);
    // The same value again: nothing redone.
    const opened = live.connects.length;
    feed(['Station.wc']).next({ dp: ['Station.wc'], value: ['Line1'] });
    await vi.advanceTimersByTimeAsync(200);
    expect(live.connects.length).toBe(opened);
    // Reassigned: the machine follows the datapoint named now, the former one is closed.
    feed(['Station.wc']).next({ dp: ['Station.wc'], value: ['Line2'] });
    await vi.advanceTimersByTimeAsync(200);
    await el.updateComplete;
    const open = live.connects.filter((c) => !c.closed).map((c) => c.dps);
    expect(open).toContainEqual(['Line2.state']);
    expect(open).not.toContainEqual(['Line1.state']);
  });

  it('values received just before leaving are dropped with the page, no timer left', async () => {
    const el = await mount(atelier(3));
    feed(['M0.state']).next({ dp: ['M0.state'], value: [1] });
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
    expect(live.connects.every((c) => c.closed)).toBe(true);
  });
});
