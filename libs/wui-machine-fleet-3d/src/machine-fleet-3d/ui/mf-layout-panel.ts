// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The layout tab of the edit panel: the symbols to place, dragged from here onto the floor, the grid, what to do with
 * the selection, and an existing layout put on the grid. Keeps nothing; the atelier view does what it asks for
 * (`wui:layout`, a {@link LayoutAsk}). Every event stays on this element.
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import { LitElement, css, html, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { MachineDef } from '../types.js';
import { MSG, localize, localizeDir, machineTypeLabel, overlapMsg } from '../i18n.js';
import { arrangementMin, type Arrangement } from '../layout/arrange.js';
import { DEFAULT_GRID_STEP, GRID_STEPS } from '../layout/geometry.js';
import { PART_STYLES } from './panel-parts.js';

/** What the tab asks the atelier view for. */
export type LayoutAsk =
  | { do: 'step'; step: number }
  | { do: 'snap'; on: boolean }
  /** A symbol taken in the tray: `event`, the press that drags it. */
  | { do: 'take'; id: string; event: PointerEvent }
  /** The symbols to put in the nearest free space. */
  | { do: 'place'; ids: string[] }
  | { do: 'arrange'; how: Arrangement }
  | { do: 'rotate' | 'duplicate' | 'delete' | 'align-grid' | 'standard' };

const ARRANGEMENTS: [Arrangement, string, MultiLangString][] = [
  ['left', 'align-objects-left', MSG.layout.alignLeft],
  ['center-x', 'align-objects-horizontally', MSG.layout.alignCenterX],
  ['right', 'align-objects-right', MSG.layout.alignRight],
  ['top', 'align-objects-top', MSG.layout.alignTop],
  ['center-z', 'align-objects-vertically', MSG.layout.alignCenterZ],
  ['bottom', 'align-objects-bottom', MSG.layout.alignBottom],
  ['spread-x', 'distribute-objects-horizontally', MSG.layout.spreadX],
  ['spread-z', 'distribute-objects-vertically', MSG.layout.spreadZ]
];

@customElement('mf-layout-panel')
export class MfLayoutPanel extends LitElement {
  static override readonly styles = [
    IXCoreStyles,
    PART_STYLES,
    css`
      .tray .item {
        cursor: grab;
        /* The finger drags the symbol, not the list. */
        touch-action: none;
        user-select: none;
      }
    `
  ];

  /** The symbols still to be placed. */
  @property({ attribute: false }) toPlace: readonly MachineDef[] = [];
  @property({ type: Number }) step: number = DEFAULT_GRID_STEP;
  @property({ type: Boolean }) snap = true;
  /** How many symbols are selected, and how many overlap another one. */
  @property({ type: Number }) selected = 0;
  @property({ type: Number }) overlaps = 0;

  override render(): TemplateResult {
    const t = MSG.layout;
    return html`
      ${this.renderTray()}
      <div class="part">
        <ix-typography format="h5">${localizeDir(t.grid)}</ix-typography>
        <ix-select
          label=${localize(t.step)}
          .value=${String(this.step)}
          @valueChange=${(e: CustomEvent<string>) => {
            const step = Number(e.detail);
            if (step > 0 && step !== this.step) this.ask({ do: 'step', step });
          }}
        >
          ${GRID_STEPS.map((s) => html`<ix-select-item label=${`${s.toLocaleString()} m`} value=${String(s)}></ix-select-item>`)}
        </ix-select>
        <ix-checkbox
          label=${localize(t.snap)}
          .checked=${this.snap}
          @checkedChange=${(e: CustomEvent<boolean>) => {
            if (e.detail !== this.snap) this.ask({ do: 'snap', on: e.detail });
          }}
        ></ix-checkbox>
        <p class="hint">${localizeDir(t.snapHint)}</p>
        ${this.overlaps > 0 ? html`<p class="alert" role="status">${overlapMsg(this.overlaps)}</p>` : nothing}
      </div>
      <div class="part">
        <div class="part__head">
          <ix-typography format="h5">${localizeDir(t.selection)}</ix-typography>
          <span class="hint">${this.selected}</span>
        </div>
        <p class="hint">${localizeDir(t.selectionHint)}</p>
        <div class="icons">
          ${ARRANGEMENTS.map(([how, icon, title]) =>
            this.icon(icon, title, this.selected < arrangementMin(how), { do: 'arrange', how })
          )}
        </div>
        <div class="icons">
          ${this.icon('rotate-90-right', t.rotate, this.selected === 0, { do: 'rotate' })}
          ${this.icon('duplicate', t.duplicate, this.selected === 0, { do: 'duplicate' })}
          ${this.icon('trashcan', t.remove, this.selected === 0, { do: 'delete' })}
        </div>
      </div>
      <div class="part">
        <ix-typography format="h5">${localizeDir(t.tidy)}</ix-typography>
        <p class="hint">${localizeDir(t.tidyHint)}</p>
        <ix-button variant="secondary" data-ask="standard" @click=${() => this.ask({ do: 'standard' })}>${localize(t.standardSizes)}</ix-button>
        <ix-button variant="secondary" data-ask="align-grid" @click=${() => this.ask({ do: 'align-grid' })}>${localize(t.alignToGrid)}</ix-button>
      </div>
    `;
  }

  private renderTray(): TemplateResult {
    const t = MSG.layout;
    return html`<div class="part tray">
      <div class="part__head">
        <ix-typography format="h5">${localizeDir(t.tray)}</ix-typography>
        <span class="hint">${this.toPlace.length}</span>
      </div>
      ${this.toPlace.length === 0
        ? html`<p class="hint">${localizeDir(t.trayEmpty)}</p>`
        : html`<p class="hint">${localizeDir(t.trayHint)}</p>
            <ul>
              ${this.toPlace.map(
                (m) => html`<li>
                  <button
                    type="button"
                    class="item"
                    title=${m.name}
                    @pointerdown=${(event: PointerEvent) => this.ask({ do: 'take', id: m.id, event })}
                    @keydown=${(e: KeyboardEvent) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      this.ask({ do: 'place', ids: [m.id] });
                    }}
                  >
                    <ix-icon name="drag-gripper" size="16"></ix-icon>
                    <span class="item__name">${m.name}</span>
                    <span class="item__note">${machineTypeLabel(m.type)}</span>
                  </button>
                </li>`
              )}
            </ul>
            <ix-button variant="secondary" data-ask="place" @click=${() => this.ask({ do: 'place', ids: this.toPlace.map((m) => m.id) })}
              >${localize(t.placeAll)}</ix-button
            >`}
    </div>`;
  }

  private icon(icon: string, title: MultiLangString, disabled: boolean, ask: LayoutAsk): TemplateResult {
    const text = localize(title);
    return html`<ix-icon-button ghost icon=${icon} title=${text} aria-label=${text} ?disabled=${disabled} @click=${() => this.ask(ask)}></ix-icon-button>`;
  }

  private ask(detail: LayoutAsk): void {
    this.dispatchEvent(new CustomEvent<LayoutAsk>('wui:layout', { detail }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mf-layout-panel': MfLayoutPanel;
  }
}
