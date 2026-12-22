// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The building of the atelier (`fields="building"`: size, bays, roof, floor, columns) or the sky around it
 * (`fields="sky"`), edited in the panel of the edit mode (mf-edit-panel.ts). Keeps nothing: each change is told at once
 * (`wui:building`, detail: the changed properties) and the scene shows it.
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import { LitElement, css, html, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import {
  DEFAULT_BUILDING,
  DEFAULT_COLUMN_COLOR,
  DEFAULT_NAV_CORNER,
  NAV_CORNER_LABELS,
  type BuildingConfig,
  type FloorType,
  type NavCorner,
  type RoofType,
  type SkyConfig,
  type SkyPreset
} from '../types.js';
import { FLOOR_PATTERNS } from '../scene/floor-patterns.js';
import { HORIZON_AT, SKY_PRESETS, chosenSky } from '../scene/sky.js';
import { MSG, localize, localizeDir } from '../i18n.js';

interface IxValueEvent {
  detail: string | number;
}

const ROOF_TYPES: [RoofType, MultiLangString][] = [
  ['shed', MSG.buildingDialog.roofShed],
  ['flat', MSG.buildingDialog.roofFlat],
  ['monoslope', MSG.buildingDialog.roofMonoslope],
  ['none', MSG.buildingDialog.roofNone]
];
// Driven from the pattern registry so new floor types appear automatically.
const FLOOR_TYPES = Object.keys(FLOOR_PATTERNS) as FloorType[];
/** Column colour presets: steel grey, RAL 9010 white, anthracite, safety yellow, petrol. */
const COLUMN_PRESETS: { color: string; label: MultiLangString }[] = [
  { color: DEFAULT_COLUMN_COLOR, label: MSG.buildingDialog.colSteel },
  { color: '#f1ece1', label: MSG.buildingDialog.colWhite },
  { color: '#383e42', label: MSG.buildingDialog.colAnthracite },
  { color: '#f0b400', label: MSG.buildingDialog.colYellow },
  { color: '#009999', label: MSG.buildingDialog.colPetrol }
];
const SKIES: Record<SkyPreset, MultiLangString> = {
  theme: MSG.buildingDialog.skyTheme,
  day: MSG.buildingDialog.skyDay,
  overcast: MSG.buildingDialog.skyOvercast,
  sunset: MSG.buildingDialog.skySunset,
  night: MSG.buildingDialog.skyNight,
  custom: MSG.buildingDialog.skyCustom
};
const NAV_CORNERS = Object.keys(NAV_CORNER_LABELS) as NavCorner[];

@customElement('mf-building-form')
export class MfBuildingForm extends LitElement {
  static override readonly styles = [
    IXCoreStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }
      .slider-head {
        display: flex;
        justify-content: space-between;
        margin-bottom: 0.1rem;
        color: var(--theme-color-soft-text);
      }
      .slider-val {
        font-weight: 600;
        color: var(--theme-color-std-text);
      }
      ix-select {
        width: 100%;
      }
      .color-field {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
      }
      .swatch {
        width: 1.25rem;
        height: 1.25rem;
        padding: 0;
        border: 1px solid var(--theme-color-soft-bdr);
        border-radius: var(--theme-default-border-radius);
        cursor: pointer;
      }
      .sky-preview {
        height: 3rem;
        border: 1px solid var(--theme-color-soft-bdr);
        border-radius: var(--theme-default-border-radius);
      }
    `
  ];

  @property({ attribute: false }) building: BuildingConfig = { ...DEFAULT_BUILDING };
  @property() fields: 'building' | 'sky' = 'building';

  override render(): TemplateResult {
    return this.fields === 'sky' ? this.renderSky() : this.renderBuilding();
  }

  private renderBuilding(): TemplateResult {
    const b = this.building;
    const t = MSG.buildingDialog;
    return html`
      ${this.slider(t.length, 'length', 40, 400, 5)} ${this.slider(t.width, 'width', 30, 200, 5)}
      ${this.slider(t.height, 'height', 5, 25, 1)} ${this.slider(t.bays, 'bays', 1, 6, 1)}
      ${this.slider(t.colStep, 'colStep', 6, 40, 1)}
      ${this.select(t.roofType, b.roofType, ROOF_TYPES.map(([value, label]) => [value, localize(label)]), (v) => ({ roofType: v as RoofType }))}
      ${this.select(t.floorType, b.floorType, FLOOR_TYPES.map((f) => [f, FLOOR_PATTERNS[f].label]), (v) => ({ floorType: v as FloorType }))}
      ${this.select(t.navButtons, b.navCorner ?? DEFAULT_NAV_CORNER, NAV_CORNERS.map((c) => [c, NAV_CORNER_LABELS[c]]), (v) => ({ navCorner: v as NavCorner }))}
      <ix-checkbox
        label=${localize(t.perimeterColumns)}
        .checked=${b.showPerimeterColumns !== false}
        @checkedChange=${(e: CustomEvent<boolean>) => this.patch({ showPerimeterColumns: e.detail })}
      ></ix-checkbox>
      <ix-checkbox
        label=${localize(t.walls)}
        .checked=${b.showWalls !== false}
        @checkedChange=${(e: CustomEvent<boolean>) => this.patch({ showWalls: e.detail })}
      ></ix-checkbox>
      <div class="color-field">
        <label for="column-color">${localizeDir(t.columnColor)}</label>
        <input
          id="column-color"
          type="color"
          .value=${b.columnColor || DEFAULT_COLUMN_COLOR}
          @input=${(e: Event) => this.patch({ columnColor: (e.target as HTMLInputElement).value })}
        />
        ${COLUMN_PRESETS.map(
          (c) => html`<button
            type="button"
            class="swatch"
            style="background: ${c.color}"
            title=${localize(c.label)}
            aria-label=${localize(c.label)}
            @click=${() => this.patch({ columnColor: c.color })}
          ></button>`
        )}
      </div>
    `;
  }

  /** The sky: the theme's, a ready-made one, or two colours (changing one of a ready-made sky makes it custom). */
  private renderSky(): TemplateResult {
    const own = chosenSky(this.building.sky);
    return html`
      <ix-select
        label=${localize(MSG.buildingDialog.sky)}
        .value=${this.shownSky}
        @valueChange=${(e: IxValueEvent) => this.selectSky(e.detail as SkyPreset)}
      >
        ${Object.entries(SKIES).map(
          ([preset, label]) => html`<ix-select-item label=${localize(label)} value=${preset}></ix-select-item>`
        )}
      </ix-select>
      ${own
        ? html`
            <div class="color-field">
              <label for="sky-zenith">${localizeDir(MSG.buildingDialog.skyZenith)}</label>
              <input
                id="sky-zenith"
                type="color"
                .value=${own.zenith}
                @input=${(e: Event) => this.patchSky({ ...own, zenith: (e.target as HTMLInputElement).value })}
              />
            </div>
            <div class="color-field">
              <label for="sky-horizon">${localizeDir(MSG.buildingDialog.skyHorizon)}</label>
              <input
                id="sky-horizon"
                type="color"
                .value=${own.horizon}
                @input=${(e: Event) => this.patchSky({ ...own, horizon: (e.target as HTMLInputElement).value })}
              />
            </div>
            <div
              class="sky-preview"
              style="background: linear-gradient(${own.zenith}, ${own.horizon} ${HORIZON_AT * 100}%)"
            ></div>
          `
        : nothing}
    `;
  }

  /** The choice in force: 'theme' as well for a stored sky out of shape. */
  private get shownSky(): SkyPreset {
    const { sky } = this.building;
    return sky && chosenSky(sky) ? sky.preset : 'theme';
  }

  private selectSky(preset: SkyPreset): void {
    // An emptied select, or the value it already shows (ix-select may announce it).
    if (!preset || preset === this.shownSky) return;
    // Custom starts from the colours shown.
    if (preset === 'custom') this.patchSky(chosenSky(this.building.sky) ?? SKY_PRESETS.day);
    else this.patch({ sky: { preset } });
  }

  private patchSky(colors: Omit<SkyConfig, 'preset'>): void {
    this.patch({ sky: { preset: 'custom', zenith: colors.zenith, horizon: colors.horizon } });
  }

  private select(
    label: MultiLangString,
    value: string,
    options: [string, string][],
    toPatch: (value: string) => Partial<BuildingConfig>
  ): TemplateResult {
    return html`<ix-select
      label=${localize(label)}
      .value=${value}
      @valueChange=${(e: IxValueEvent) => {
        if (e.detail && e.detail !== value) this.patch(toPatch(String(e.detail)));
      }}
    >
      ${options.map(([v, text]) => html`<ix-select-item label=${text} value=${v}></ix-select-item>`)}
    </ix-select>`;
  }

  // eslint-disable-next-line max-params -- a labelled slider needs its bounds/step
  private slider(
    label: MultiLangString,
    key: 'length' | 'width' | 'height' | 'bays' | 'colStep',
    min: number,
    max: number,
    step: number
  ): TemplateResult {
    const value = this.building[key];
    return html`
      <div>
        <div class="slider-head">
          <span>${localizeDir(label)}</span>
          <span class="slider-val">${value}</span>
        </div>
        <ix-slider
          .value=${value}
          min=${min}
          max=${max}
          step=${step}
          aria-label=${localize(label)}
          @valueChange=${(e: IxValueEvent) => this.patch({ [key]: Number(e.detail) })}
        ></ix-slider>
      </div>
    `;
  }

  /** Told only when something changes: an iX field may announce the value it was given. */
  private patch(patch: Partial<BuildingConfig>): void {
    if (JSON.stringify({ ...this.building, ...patch }) === JSON.stringify(this.building)) return;
    this.dispatchEvent(new CustomEvent<Partial<BuildingConfig>>('wui:building', { detail: patch }));
  }
}
