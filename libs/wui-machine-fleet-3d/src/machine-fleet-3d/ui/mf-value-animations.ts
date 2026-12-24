// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The animations of a GLB model that follow a value (position mode, edit panel, Symbol tab): for each one, the range of
 * values from its first frame to its last (every symbol of the model), the datapoint this symbol reads, its value now,
 * and a slider to see it at any point. Keeps nothing; tells `wui:value-animation` ({ clip, range }: no range = it no
 * longer follows a value), `wui:clip-dp` ({ clip, dp }) and `wui:try-value` ({ clip, progress 0..1 }, null to stop).
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import { LitElement, css, html, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { ValueAnimation } from '../types.js';
import { DEFAULT_VALUE_RANGE, clipProgress } from '../value-animations.js';
import { MSG, localize, localizeDir } from '../i18n.js';
// `mf-dp-field` is registered by the atelier view: it brings the platform's data selector, which the panel's tests do without.

/** Steps of the slider that tries an animation out. */
const TRY_STEPS = 100;

@customElement('mf-value-animations')
export class MfValueAnimations extends LitElement {
  static override readonly styles = [
    IXCoreStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }
      .clip {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        padding-bottom: 0.75rem;
        border-bottom: var(--theme-std-bdr-1) solid var(--theme-color-soft-bdr);
      }
      .head,
      .range,
      .try {
        display: flex;
        align-items: center;
        gap: 0.4rem;
      }
      .head b {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .range ix-number-input {
        flex: 1;
        min-width: 0;
      }
      .try ix-slider {
        flex: 1;
        min-width: 0;
      }
      .hint,
      .now {
        margin: 0;
        color: var(--theme-color-soft-text);
        font-size: var(--theme-ms-font-size);
      }
    `
  ];

  /** Names of the model's animations. */
  @property({ attribute: false }) clips: string[] = [];
  /** Those that follow a value, and their range (every symbol of the model). */
  @property({ attribute: false }) ranges: Record<string, ValueAnimation> = {};
  /** This symbol's datapoint for each, and its value now. */
  @property({ attribute: false }) dps: Record<string, string> = {};
  @property({ attribute: false }) values: Record<string, number> = {};
  /** The one set by hand, and where. */
  @property({ attribute: false }) trying: { clip: string; progress: number } | null = null;

  override render(): TemplateResult {
    const followed = this.clips.filter((c) => c in this.ranges);
    const free = this.clips.filter((c) => !(c in this.ranges));
    return html`<p class="hint">${localizeDir(MSG.valueAnim.hint)}</p>
      ${followed.map((c) => this.renderClip(c, this.ranges[c] ?? DEFAULT_VALUE_RANGE))}
      ${free.length === 0
        ? nothing
        : html`<ix-select
            label=${localize(MSG.valueAnim.add)}
            .value=${''}
            @valueChange=${(e: CustomEvent<string | string[]>) => {
              const clip = String(e.detail ?? '');
              if (free.includes(clip)) this.emit('value-animation', { clip, range: { ...DEFAULT_VALUE_RANGE } });
            }}
          >
            ${free.map((c) => html`<ix-select-item label=${c} value=${c}></ix-select-item>`)}
          </ix-select>`}`;
  }

  private renderClip(clip: string, range: ValueAnimation): TemplateResult {
    const value = this.values[clip];
    const tried = this.trying?.clip === clip ? this.trying.progress : null;
    const at = tried ?? clipProgress(range, value) ?? 0;
    return html`<div class="clip">
      <div class="head">
        <b title=${clip}>${clip}</b>
        <ix-icon-button
          ghost
          icon="trashcan"
          title=${localize(MSG.valueAnim.remove)}
          @click=${() => this.emit('value-animation', { clip })}
        ></ix-icon-button>
      </div>
      <mf-dp-field
        label=${localize(MSG.valueAnim.dp)}
        .value=${this.dps[clip] ?? ''}
        @wui:change=${(e: CustomEvent<{ value: string }>) => {
          // Told here, not to the panel's listeners further up.
          e.stopPropagation();
          if (e.detail.value !== (this.dps[clip] ?? '')) this.emit('clip-dp', { clip, dp: e.detail.value });
        }}
      ></mf-dp-field>
      <div class="range">
        ${this.bound(MSG.valueAnim.min, range.min, (min) => ({ ...range, min }), clip)}
        ${this.bound(MSG.valueAnim.max, range.max, (max) => ({ ...range, max }), clip)}
      </div>
      <p class="now">${localizeDir(MSG.valueAnim.now)} ${value === undefined || !Number.isFinite(value) ? '—' : value}</p>
      <div class="try">
        <ix-slider
          aria-label=${localize(MSG.valueAnim.try)}
          min="0"
          max=${TRY_STEPS}
          step="1"
          .value=${Math.round(at * TRY_STEPS)}
          @valueChange=${(e: CustomEvent<number>) => {
            const progress = Number(e.detail) / TRY_STEPS;
            // A slider may announce the value it was given.
            if (Number.isFinite(progress) && Math.abs(progress - at) > 1 / (2 * TRY_STEPS)) this.emit('try-value', { clip, progress });
          }}
        ></ix-slider>
        <ix-icon-button
          ghost
          icon="undo"
          title=${localize(MSG.valueAnim.tryStop)}
          ?disabled=${tried === null}
          @click=${() => this.emit('try-value', null)}
        ></ix-icon-button>
      </div>
    </div>`;
  }

  // eslint-disable-next-line max-params -- a bound of the range is told with its animation
  private bound(label: MultiLangString, value: number, toRange: (v: number) => ValueAnimation, clip: string): TemplateResult {
    return html`<ix-number-input
      label=${localize(label)}
      .value=${value}
      @valueChange=${(e: CustomEvent<number>) => {
        const next = Number(e.detail);
        // Emptied, or on its way to a number: the range stays as it is.
        if (Number.isFinite(next) && next !== value) this.emit('value-animation', { clip, range: toRange(next) });
      }}
    ></ix-number-input>`;
  }

  private emit(name: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(`wui:${name}`, { detail }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mf-value-animations': MfValueAnimations;
  }
}
