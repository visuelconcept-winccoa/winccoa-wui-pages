// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The everyday settings of one symbol, edited in the panel of the edit mode (mf-edit-panel.ts): `fields="identity"`
 * (name, type, marker) or `fields="look"` (rotation, scale, colour, shown). Each change is told at once
 * (`wui:symbol-patch`, detail: the changed properties); everything else stays in `mf-machine-dialog`.
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import { LitElement, css, html, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { MachineDef, MachineType } from '../types.js';
import { MACHINE_TYPES } from './mf-machine-dialog.js';
import { MSG, localize, localizeDir, machineTypeLabel } from '../i18n.js';
import { nameTaken } from '../symbol-names.js';
import { SYMBOL_SCALE_MAX, SYMBOL_SCALE_MIN, storedScale, symbolScale, type ScaledMachineDef } from '../symbol-scale.js';

interface IxValueEvent {
  detail: string | number;
}

const ROTATION_STEP = 15;
const DEFAULT_COLOR = '#3B82F6';

@customElement('mf-symbol-form')
export class MfSymbolForm extends LitElement {
  static override readonly styles = [
    IXCoreStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }
      ix-input,
      ix-select,
      ix-number-input {
        width: 100%;
      }
      .row {
        display: flex;
        align-items: center;
        gap: 0.5rem;
      }
      .row--spread {
        justify-content: space-between;
      }
      .slider-head {
        display: flex;
        justify-content: space-between;
        color: var(--theme-color-soft-text);
      }
      .slider-val {
        font-weight: 600;
        color: var(--theme-color-std-text);
      }
    `
  ];

  @property({ attribute: false }) machine!: MachineDef;
  /** The atelier's symbols, for the unique-name check (#276). */
  @property({ attribute: false }) siblings: ReadonlyArray<{ id: string; name: string }> = [];
  @property() fields: 'identity' | 'look' = 'identity';

  /** A name typed and refused (empty, or taken): shown with its error, not told. */
  @state() private refusedName: string | null = null;

  protected override willUpdate(changed: PropertyValues): void {
    const before = changed.get('machine') as MachineDef | undefined;
    if (before && before.id !== this.machine.id) this.refusedName = null;
  }

  override render(): TemplateResult {
    return this.fields === 'look' ? this.renderLook() : this.renderIdentity();
  }

  private renderIdentity(): TemplateResult {
    const m = this.machine;
    const t = MSG.machineDialog;
    const name = this.refusedName ?? m.name;
    const error = this.nameError(name);
    return html`
      <ix-input
        label=${localize(t.fieldName)}
        class=${error ? 'ix-invalid' : ''}
        invalid-text=${error}
        .value=${name}
        @valueChange=${(e: IxValueEvent) => this.onName(String(e.detail))}
      ></ix-input>
      <ix-select
        label=${localize(t.fieldType)}
        .value=${m.type}
        @valueChange=${(e: IxValueEvent) => {
          if (e.detail) this.patch({ type: e.detail as MachineType });
        }}
      >
        ${MACHINE_TYPES.map((type) => html`<ix-select-item label=${machineTypeLabel(type)} value=${type}></ix-select-item>`)}
      </ix-select>
      <ix-input
        label=${localize(t.fieldLoc)}
        .value=${m.loc ?? ''}
        @valueChange=${(e: IxValueEvent) => this.patch({ loc: String(e.detail) || undefined })}
      ></ix-input>
    `;
  }

  private renderLook(): TemplateResult {
    const m = this.machine as ScaledMachineDef;
    const t = MSG.machineDialog;
    const rotation = m.rotationY ?? 0;
    return html`
      <div>
        <div class="slider-head">
          <span>${localizeDir(t.rotationLabel)}</span>
          <span class="slider-val">${rotation}°</span>
        </div>
        <ix-slider
          .value=${rotation}
          min="0"
          max=${360 - ROTATION_STEP}
          step=${ROTATION_STEP}
          aria-label=${localize(t.rotationLabel)}
          @valueChange=${(e: IxValueEvent) => this.patch({ rotationY: Number(e.detail) })}
        ></ix-slider>
      </div>
      <ix-number-input
        label=${localize(t.scaleLabel)}
        helper-text=${localize(t.scaleHint)}
        min=${SYMBOL_SCALE_MIN}
        max=${SYMBOL_SCALE_MAX}
        step="0.1"
        .value=${symbolScale(m)}
        @valueChange=${(e: IxValueEvent) => {
          const scale = Number(e.detail);
          // Emptied, or on its way to a number: the scale it has stays.
          if (scale > 0) this.patch({ symbolScale: storedScale(scale) } as Partial<MachineDef>);
        }}
      ></ix-number-input>
      <div class="row">
        <label for="symbol-color">${localizeDir(t.colour)}</label>
        <input
          id="symbol-color"
          type="color"
          .value=${m.color ?? DEFAULT_COLOR}
          @input=${(e: Event) => this.patch({ color: (e.target as HTMLInputElement).value })}
        />
        <ix-icon-button
          ghost
          size="16"
          icon="undo"
          title=${localize(t.defaultColour)}
          ?disabled=${m.color == null}
          @click=${() => this.patch({ color: undefined })}
        ></ix-icon-button>
      </div>
      <div class="row row--spread">
        <span>${localizeDir(t.showInScene)}</span>
        <ix-toggle
          hide-text
          aria-label=${localize(t.showInScene)}
          .checked=${!m.hidden}
          @checkedChange=${(e: CustomEvent<boolean>) => this.patch({ hidden: e.detail ? undefined : true })}
        ></ix-toggle>
      </div>
    `;
  }

  /** Empty, or the reason the name is refused: required, and unique in the atelier (#276). */
  private nameError(name: string): string {
    if (name.trim() === '') return localize(MSG.machineDialog.nameRequired);
    return nameTaken(name, this.machine.id, this.siblings) ? localize(MSG.machineDialog.nameTaken) : '';
  }

  private onName(name: string): void {
    this.refusedName = this.nameError(name) ? name : null;
    if (this.refusedName === null) this.patch({ name });
  }

  /** Told only when something changes: an iX field may announce the value it was given. */
  private patch(patch: Partial<MachineDef>): void {
    const changed = Object.entries(patch).some(([key, value]) => (this.machine as unknown as Record<string, unknown>)[key] !== value);
    if (!changed) return;
    this.dispatchEvent(new CustomEvent<Partial<MachineDef>>('wui:symbol-patch', { detail: patch }));
  }
}
