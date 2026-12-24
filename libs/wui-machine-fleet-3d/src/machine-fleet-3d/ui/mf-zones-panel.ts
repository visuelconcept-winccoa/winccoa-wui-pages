// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The zones tab of the edit panel: the atelier's zones, the selected one's settings, and the placement markers left by
 * an atelier laid out before the zones, each made a zone or removed. Keeps only a name being typed; the atelier view
 * does what it asks for (`wui:zones`, a {@link ZonesAsk}).
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { zoneOf } from '@visuelconcept-winccoa/wui-fleet-core/zones.js';
import type { MachineDef, PlacementMarker, Zone } from '../types.js';
import { MSG, localize, localizeDir, machineCountMsg } from '../i18n.js';
import { nameTaken } from '../symbol-names.js';
import { ZONE_MIN } from '../layout/zone-edit.js';
import { PART_STYLES, metres } from './panel-parts.js';

export type ZonesAsk =
  | { do: 'select'; id: string | null }
  | { do: 'patch'; id: string; patch: Partial<Omit<Zone, 'id'>> }
  | { do: 'delete'; id: string }
  /** The markers to make zones, or the one to remove. */
  | { do: 'convert'; markers: string[] }
  | { do: 'drop-marker'; id: string };

@customElement('mf-zones-panel')
export class MfZonesPanel extends LitElement {
  static override readonly styles = [
    IXCoreStyles,
    PART_STYLES,
    css`
      button.item {
        cursor: pointer;
      }
      .item--active {
        border-color: var(--theme-color-primary);
      }
      .swatch {
        flex-shrink: 0;
        width: 1rem;
        height: 1rem;
        border-radius: var(--theme-default-border-radius);
        background: var(--zone);
      }
      .color {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
    `
  ];

  @property({ attribute: false }) zones: readonly Zone[] = [];
  @property({ attribute: false }) machines: readonly MachineDef[] = [];
  @property({ attribute: false }) markers: readonly PlacementMarker[] = [];
  /** The zone selected here or in the scene. */
  @property({ attribute: false }) selected: string | null = null;

  /** A name typed and refused (empty, or taken): shown with its error, not told. */
  @state() private refusedName: string | null = null;

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has('selected')) this.refusedName = null;
  }

  override render(): TemplateResult {
    const count = (zone: Zone): number => this.machines.filter((m) => zoneOf(m, this.zones) === zone).length;
    return html`
      ${this.markers.length > 0 ? this.renderMarkers() : nothing}
      ${this.zones.length === 0
        ? html`<p class="hint">${localizeDir(MSG.zones.none)}</p>`
        : html`<ul>
            ${this.zones.map((zone) => {
              const active = zone.id === this.selected;
              return html`<li>
                <button
                  type="button"
                  class="item ${active ? 'item--active' : ''}"
                  aria-expanded=${active ? 'true' : 'false'}
                  @click=${() => this.ask({ do: 'select', id: active ? null : zone.id })}
                >
                  <span class="swatch" style="--zone: ${zone.color}"></span>
                  <span class="item__name">${zone.name}</span>
                  <span class="item__note">${machineCountMsg(count(zone))}</span>
                </button>
                ${active ? this.renderZone(zone) : nothing}
              </li>`;
            })}
          </ul>`}
      <p class="hint">${localizeDir(MSG.zones.visualOnly)}</p>
    `;
  }

  private renderZone(zone: Zone): TemplateResult {
    const t = MSG.zones;
    const name = this.refusedName ?? zone.name;
    const error = this.nameError(name, zone.id);
    return html`<div class="part">
      <ix-input
        label=${localize(t.name)}
        class=${error ? 'ix-invalid' : ''}
        invalid-text=${error}
        .value=${name}
        @valueChange=${(e: CustomEvent<string>) => this.onName(zone, String(e.detail))}
      ></ix-input>
      <div class="color">
        <label for="zone-color">${localizeDir(t.color)}</label>
        <input
          id="zone-color"
          type="color"
          .value=${zone.color}
          @input=${(e: Event) => this.ask({ do: 'patch', id: zone.id, patch: { color: (e.target as HTMLInputElement).value } })}
        />
      </div>
      <div class="grid2">
        ${this.number(zone, 'x', MSG.layout.posX)} ${this.number(zone, 'z', MSG.layout.posZ)}
        ${this.number(zone, 'w', MSG.layout.width, ZONE_MIN)} ${this.number(zone, 'd', MSG.layout.depth, ZONE_MIN)}
      </div>
      <ix-button variant="secondary" icon="trashcan" @click=${() => this.ask({ do: 'delete', id: zone.id })}>${localize(t.remove)}</ix-button>
      <p class="hint">${localizeDir(t.removeHint)}</p>
    </div>`;
  }

  private number(zone: Zone, key: 'x' | 'z' | 'w' | 'd', label: MultiLangString, min?: number): TemplateResult {
    const value = metres(zone[key]);
    return html`<ix-number-input
      label=${localize(label)}
      min=${min ?? nothing}
      step="0.5"
      .value=${value}
      @valueChange=${(e: CustomEvent<number>) => {
        const next = Number(e.detail);
        // Emptied, or on its way to a number: the zone stays as it is.
        if (e.detail === null || !Number.isFinite(next) || next === value || next < (min ?? -Infinity)) return;
        this.ask({ do: 'patch', id: zone.id, patch: { [key]: next } });
      }}
    ></ix-number-input>`;
  }

  private renderMarkers(): TemplateResult {
    const t = MSG.zones;
    const bound = (k: PlacementMarker): number => this.machines.filter((m) => m.markerId === k.id).length;
    const used = this.markers.filter((k) => bound(k) > 0);
    return html`<div class="part markers">
      <ix-typography format="h5">${localizeDir(t.markers)}</ix-typography>
      <p class="hint">${localizeDir(t.markersHint)}</p>
      <ul>
        ${this.markers.map(
          (k) => html`<li class="item">
            <span class="item__name" title=${k.label}>${k.label}</span>
            <span class="item__note">${machineCountMsg(bound(k))}</span>
            <ix-icon-button ghost size="16" icon="zone" title=${localize(t.convert)} aria-label=${localize(t.convert)} @click=${() => this.ask({ do: 'convert', markers: [k.id] })}></ix-icon-button>
            <ix-icon-button ghost size="16" icon="trashcan" title=${localize(t.dropMarker)} aria-label=${localize(t.dropMarker)} @click=${() => this.ask({ do: 'drop-marker', id: k.id })}></ix-icon-button>
          </li>`
        )}
      </ul>
      ${used.length > 0
        ? html`<ix-button variant="secondary" @click=${() => this.ask({ do: 'convert', markers: used.map((k) => k.id) })}>${localize(t.convertAll)}</ix-button>`
        : nothing}
    </div>`;
  }

  /** Empty, or why the name is refused: required, and unique — the filter bar tells the zones by it. */
  private nameError(name: string, id: string): string {
    if (name.trim() === '') return localize(MSG.machineDialog.nameRequired);
    return nameTaken(name, id, this.zones) ? localize(MSG.zones.nameTaken) : '';
  }

  private onName(zone: Zone, name: string): void {
    this.refusedName = this.nameError(name, zone.id) ? name : null;
    if (this.refusedName === null && name !== zone.name) this.ask({ do: 'patch', id: zone.id, patch: { name } });
  }

  private ask(detail: ZonesAsk): void {
    this.dispatchEvent(new CustomEvent<ZonesAsk>('wui:zones', { detail }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mf-zones-panel': MfZonesPanel;
  }
}
