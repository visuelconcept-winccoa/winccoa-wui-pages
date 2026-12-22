// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClickSelect } from './click-select.js';

describe('ClickSelect', () => {
  let selected: string | null;
  let clicks: ClickSelect;
  /** A click on `id` at `at` ms, the timers run up to it. */
  const click = (id: string, at: number): void => {
    vi.advanceTimersByTime(at - Date.now());
    clicks.click(id, selected, at);
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: 0 });
    selected = null;
    clicks = new ClickSelect((id) => (selected = id));
  });
  afterEach(() => vi.useRealTimers());

  it('selects a machine, and lets it go at the next click', () => {
    click('a', 0);
    expect(selected).toBe('a');
    click('a', 2000);
    vi.runAllTimers();
    expect(selected).toBeNull();
  });

  it('a double click keeps the machine selected, selected before or not', () => {
    for (const start of [0, 5000]) {
      click('a', start);
      click('a', start + 200);
      vi.runAllTimers();
      expect(selected).toBe('a');
    }
  });

  it('a slow double click on the selected machine ends with it selected', () => {
    selected = 'a';
    click('a', 0);
    click('a', 450);
    vi.runAllTimers();
    expect(selected).toBe('a');
  });

  it('another machine clicked meanwhile is the one selected', () => {
    selected = 'a';
    click('a', 0);
    click('b', 100);
    vi.runAllTimers();
    expect(selected).toBe('b');
  });

  it('cancel drops the pending release', () => {
    selected = 'a';
    click('a', 0);
    clicks.cancel();
    vi.runAllTimers();
    expect(selected).toBe('a');
  });
});
