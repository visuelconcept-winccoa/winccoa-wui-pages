// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * A click on a machine selects it; a click on the selected machine lets it go — a moment later, in case the click
 * is the first of a double click (scene/close-up.ts), which keeps the machine selected.
 */

/** Two clicks on the same machine within this time are a double click (ms; the usual system setting). */
export const DOUBLE_CLICK_MS = 500;
/** How long a click on the selected machine waits for a second one before it lets go (ms). */
export const RELEASE_MS = 300;

export class ClickSelect {
  private last = { id: '', at: Number.NEGATIVE_INFINITY };
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly select: (id: string | null) => void) {}

  /** A click on machine `id`, `selected` being the machine selected now; `now` in ms. */
  click(id: string, selected: string | null, now = performance.now()): void {
    const second = this.last.id === id && now - this.last.at < DOUBLE_CLICK_MS;
    // A third click starts anew.
    this.last = second ? { id: '', at: Number.NEGATIVE_INFINITY } : { id, at: now };
    this.cancel();
    if (second || selected !== id) this.select(id);
    else this.timer = setTimeout(() => this.select(null), RELEASE_MS);
  }

  /** The pending release dropped: something else selected, or the view closed. */
  cancel(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
