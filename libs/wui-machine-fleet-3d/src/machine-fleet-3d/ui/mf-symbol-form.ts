// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The everyday settings of one symbol, edited in the panel of the edit mode (mf-edit-panel.ts): `fields="identity"`
 * (name, type, location), `fields="place"` (position from the corner of its zone, rotation, size on the floor) or
 * `fields="look"` (colour, shown, name shown over it). Each change is told at once
 * (`wui:symbol-patch`, detail: the changed properties); everything else stays in `mf-machine-dialog`.
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import { LitElement, css, html, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { zoneOf } from '@visuelconcept-winccoa/wui-fleet-core/zones.js';
import type { MachineDef, MachineType, Zone } from '../types.js';
import { MACHINE_TYPES } from './mf-machine-dialog.js';
import { MSG, fromZoneMsg, localize, localizeDir, machineTypeLabel } from '../i18n.js';
import { nameTaken } from '../symbol-names.js';
import { FOOTPRINT_MAX, FOOTPRINT_MIN, ownFootprint } from '../layout/footprint.js';
import { metres } from './panel-parts.js';

interface IxValueEvent {
  detail: string | number | null;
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
      .grid2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.5rem;
      }
      .hint {
        margin: 0;
        color: var(--theme-color-soft-text);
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
  @property() fields: 'identity' | 'place' | 'look' = 'identity';
  /** The atelier's zones: the position is told from the corner of the one the symbol stands in. */
  @property({ attribute: false }) zones: readonly Zone[] = [];
  /** The standard size of the symbol's model, and the size it takes now (m); null until the scene has it. */
  @property({ attribute: false }) standard: [number, number] | null = null;
  @property({ attribute: false }) size: [number, number] | null = null;

  /** A name typed and refused (empty, or taken): shown with its error, not told. */
  @state() private refusedName: string | null = null;

  protected override willUpdate(changed: PropertyValues): void {
    const before = changed.get('machine') as MachineDef | undefined;
    if (before && before.id !== this.machine.id) this.refusedName = null;
  }

  override render(): TemplateResult {
    if (this.fields === 'place') return this.renderPlace();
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

  private renderPlace(): TemplateResult {
    const m = this.machine;
    const t = MSG.machineDialog;
    const rotation = m.rotationY ?? 0;
    const zone = zoneOf(m, this.zones);
    return html`
      <div class="grid2">
        ${this.metresField(MSG.layout.posX, m.x - (zone?.x ?? 0), (v) => this.patch({ x: metres(v + (zone?.x ?? 0)) }))}
        ${this.metresField(MSG.layout.posZ, m.z - (zone?.z ?? 0), (v) => this.patch({ z: metres(v + (zone?.z ?? 0)) }))}
      </div>
      <p class="hint">${zone ? fromZoneMsg(zone.name) : localizeDir(MSG.layout.fromBuilding)}</p>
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
      ${this.renderSize()}
    `;
  }

  /** Standard, or its own metres; a symbol laid out before the grid keeps its former size until one is chosen. */
  private renderSize(): TemplateResult {
    const t = MSG.layout;
    const { footprint } = this.machine;
    const own = Array.isArray(footprint) ? footprint : null;
    const kind = own ? 'own' : (footprint ?? 'model');
    const said = (label: MultiLangString, size: [number, number] | null): string =>
      size ? `${localize(label)} (${size.map((v) => metres(v).toLocaleString()).join(' × ')} m)` : localize(label);
    return html`
      <ix-select
        label=${localize(t.size)}
        .value=${kind}
        @valueChange=${(e: IxValueEvent) => {
          if (e.detail === kind) return;
          if (e.detail === 'standard') this.patch({ footprint: 'standard' });
          else if (e.detail === 'own') this.patch({ footprint: ownFootprint(...(this.size ?? [1, 1])) ?? [1, 1] });
        }}
      >
        <ix-select-item label=${said(t.sizeStandard, this.standard)} value="standard"></ix-select-item>
        <ix-select-item label=${localize(t.sizeOwn)} value="own"></ix-select-item>
        ${kind === 'model' ? html`<ix-select-item label=${said(t.sizeModel, this.size)} value="model"></ix-select-item>` : ''}
      </ix-select>
      ${own
        ? html`<div class="grid2">
            ${this.metresField(t.width, own[0], (v) => this.patchSize(v, own[1]), FOOTPRINT_MIN)}
            ${this.metresField(t.depth, own[1], (v) => this.patchSize(own[0], v), FOOTPRINT_MIN)}
          </div>`
        : ''}
    `;
  }

  private patchSize(w: number, d: number): void {
    const footprint = ownFootprint(w, d);
    if (footprint) this.patch({ footprint });
  }

  private metresField(label: MultiLangString, value: number, tell: (v: number) => void, min?: number): TemplateResult {
    const shown = metres(value);
    return html`<ix-number-input
      label=${localize(label)}
      min=${min ?? -10 * FOOTPRINT_MAX}
      max=${min === undefined ? 10 * FOOTPRINT_MAX : FOOTPRINT_MAX}
      step="0.5"
      .value=${shown}
      @valueChange=${(e: IxValueEvent) => {
        const v = Number(e.detail);
        // Emptied, or on its way to a number: the value it has stays.
        if (e.detail === null || e.detail === '' || !Number.isFinite(v) || v === shown || v < (min ?? -Infinity)) return;
        tell(v);
      }}
    ></ix-number-input>`;
  }

  private renderLook(): TemplateResult {
    const m = this.machine;
    const t = MSG.machineDialog;
    return html`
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
      <div class="row row--spread">
        <span>${localizeDir(t.showName)}</span>
        <ix-toggle
          hide-text
          aria-label=${localize(t.showName)}
          .checked=${m.showName === true}
          ?disabled=${m.hidden === true}
          @checkedChange=${(e: CustomEvent<boolean>) => this.patch({ showName: e.detail ? true : undefined })}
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
