// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The box of the selected symbol's GLB model in the edit panel's Symbol tab (model-box.ts): where it comes from, its
 * size and offset, typed for every symbol of the model in the atelier, or given back to the model. Keeps nothing: tells
 * the box typed (`wui:model-box`, a {@link ModelBox}), or `null` for the model's own.
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { ModelBox } from '../types.js';
import { MSG, localize, localizeDir } from '../i18n.js';
import { BOX_MAX, BOX_MIN, ownModelBox, type ModelBoxSource } from '../layout/model-box.js';
import { PART_STYLES, metres } from './panel-parts.js';

/** The box of a symbol's model as the scene has it (`SceneController.modelBoxOf`). */
export interface ModelBoxInfo {
  box: ModelBox;
  source: ModelBoxSource;
}

const SOURCES: Record<ModelBoxSource, MultiLangString> = {
  model: MSG.modelBox.sourceModel,
  glb: MSG.modelBox.sourceGlb,
  atelier: MSG.modelBox.sourceAtelier
};

type Field = 'w' | 'd' | 'h' | 'x' | 'z';

@customElement('mf-model-box')
export class MfModelBox extends LitElement {
  static override readonly styles = [IXCoreStyles, PART_STYLES];

  @property({ attribute: false }) info: ModelBoxInfo | null = null;

  override render(): TemplateResult | typeof nothing {
    const info = this.info;
    if (!info) return nothing;
    const t = MSG.modelBox;
    return html`
      <p class="hint">${localizeDir(t.hint)}</p>
      <p class="hint"><b>${localizeDir(SOURCES[info.source])}</b></p>
      <div class="grid2">
        ${this.number(info.box, 'w', MSG.layout.width, BOX_MIN)} ${this.number(info.box, 'd', MSG.layout.depth, BOX_MIN)}
        ${this.number(info.box, 'h', t.height, BOX_MIN)}
        <span></span>
        ${this.number(info.box, 'x', t.offsetX)} ${this.number(info.box, 'z', t.offsetZ)}
      </div>
      ${info.source === 'atelier'
        ? html`<ix-button variant="secondary" icon="undo" @click=${() => this.tell(null)}>${localize(t.reset)}</ix-button>`
        : nothing}
    `;
  }

  private number(box: ModelBox, key: Field, label: MultiLangString, min?: number): TemplateResult {
    const value = metres(box[key] ?? 0);
    return html`<ix-number-input
      label=${localize(label)}
      min=${min ?? -BOX_MAX}
      max=${BOX_MAX}
      step="0.1"
      .value=${value}
      @valueChange=${(e: CustomEvent<number>) => {
        const next = Number(e.detail);
        // Emptied, or on its way to a number: the box stays as it is.
        if (e.detail === null || !Number.isFinite(next) || next === value || next < (min ?? -BOX_MAX)) return;
        const typed = ownModelBox({ ...box, [key]: next });
        if (typed) this.tell(typed);
      }}
    ></ix-number-input>`;
  }

  private tell(box: ModelBox | null): void {
    this.dispatchEvent(new CustomEvent<ModelBox | null>('wui:model-box', { detail: box }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mf-model-box': MfModelBox;
  }
}
