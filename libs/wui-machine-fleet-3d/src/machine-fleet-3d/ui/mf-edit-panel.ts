// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The panel of the edit mode, laid over the scene: vertical tabs (symbol, layout, zones, atelier, display, library, file) and,
 * in each, sections that fold. Docked left or right, resized by its inner edge, closed and opened by its tabs. What is simple is
 * edited here and shown at once in the scene; the dense editors stay large dialogs, opened from here.
 *
 * Keeps nothing but the sections folded: the atelier view owns the data and the panel's place (`prefs`). Events (none
 * bubble up): `wui:panel` ({ prefs, done }: `done` false while the edge is dragged), `wui:rename` (name), `wui:building` and
 * `wui:symbol-patch` (the changed properties), `wui:animation` and `wui:try` (mf-state-animations.ts), `wui:symbol-dialog` (tab of the dialog), `wui:command` ({@link EditCommand}),
 * `wui:layout` (mf-layout-panel.ts), `wui:zones` (mf-zones-panel.ts), `wui:model-box` (mf-model-box.ts), `wui:value-animation`,
 * `wui:clip-dp` and `wui:try-value` (mf-value-animations.ts), `wui:floor-marks` and `wui:floor-curtain` (the Display tab).
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import { LitElement, css, html, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  EDIT_PANEL_TABS,
  EDIT_PANEL_WIDTH_MAX,
  EDIT_PANEL_WIDTH_MIN,
  type EditPanelPrefs,
  type EditPanelTab
} from '@visuelconcept-winccoa/wui-fleet-core/user-views.js';
import { DEFAULT_BUILDING, DEFAULT_FLOOR_MARKS, type BuildingConfig, type FloorMarks, type GlbResource, type MachineDef, type StateAnimation, type StateDef, type StateMapping, type ValueAnimation, type Zone } from '../types.js';
import { MSG, localize, localizeDir } from '../i18n.js';
import './mf-building-form.js';
import './mf-layout-panel.js';
import './mf-model-box.js';
import type { ModelBoxInfo } from './mf-model-box.js';
import './mf-state-animations.js';
import './mf-value-animations.js';
import './mf-symbol-form.js';
import './mf-zones-panel.js';

/** The GLB model of the selected symbol: its animations, and what they are for in each state. */
export interface ModelAnimationsInfo {
  clips: string[];
  states: StateDef[];
  chosen: Record<string, StateAnimation>;
  /** The state whose animation is being tried out. */
  trying: string | null;
  /** The animations that follow a value (every symbol of the model), and this symbol's datapoints and values. */
  ranges: Record<string, ValueAnimation>;
  clipDps: Record<string, string>;
  clipValues: Record<string, number>;
  /** The one set by hand on this symbol, and where (0..1). */
  tryingValue: { clip: string; progress: number } | null;
}

/** What a button of the panel asks for. */
export type EditCommand =
  | 'opening'
  | 'mappings'
  | 'catalog'
  | 'import'
  | 'export'
  | 'delete-atelier'
  | 'delete-symbol';

const FLOOR_MARKS: Record<FloorMarks, MultiLangString> = {
  abnormal: MSG.edit.floorMarksAbnormal,
  faults: MSG.edit.floorMarksFaults,
  off: MSG.edit.floorMarksOff
};

const TABS: Record<EditPanelTab, MultiLangString> = {
  symbol: MSG.edit.tabSymbol,
  layout: MSG.layout.tab,
  zones: MSG.zones.tab,
  atelier: MSG.edit.tabAtelier,
  display: MSG.edit.tabDisplay,
  library: MSG.edit.tabLibrary,
  file: MSG.edit.tabFile
};
/** Width (px) an arrow key gives or takes on the edge. */
const WIDTH_KEY_STEP = 20;
/** Tabs of the symbol dialog (mf-machine-dialog.ts). */
const DIALOG_TAB = { general: 0, state: 1, params: 2, kpi: 5 };

@customElement('mf-edit-panel')
export class MfEditPanel extends LitElement {
  static override readonly styles = [IXCoreStyles, panelStyles()];

  @property({ attribute: false }) prefs!: EditPanelPrefs;
  @property({ attribute: false }) atelierName = '';
  @property({ attribute: false }) building: BuildingConfig = { ...DEFAULT_BUILDING };
  /** The symbol selected in the scene, or null. */
  @property({ attribute: false }) machine: MachineDef | null = null;
  /** Absent: the symbol has no GLB model, or it is not read yet. */
  @property({ attribute: false }) animations?: ModelAnimationsInfo;
  @property({ attribute: false }) machines: MachineDef[] = [];
  @property({ attribute: false }) mappings: StateMapping[] = [];
  @property({ attribute: false }) glbResources: GlbResource[] = [];
  @property({ attribute: false }) billboardResources: GlbResource[] = [];
  /** Which machines the atelier marks on the floor (`DisplayConfig.floorMarks`). */
  @property({ attribute: false }) floorMarks: FloorMarks = DEFAULT_FLOOR_MARKS;
  /** Whether a curtain of light rises from the marks (`DisplayConfig.floorCurtain`). */
  @property({ attribute: false }) floorCurtain = true;

  @property({ attribute: false }) zones: readonly Zone[] = [];
  /** The zone selected in the scene or in the list. */
  @property({ attribute: false }) zoneId: string | null = null;
  /** The selected zone as typed over another one, not saved; null: none. */
  @property({ attribute: false }) zoneDraft: Zone | null = null;
  /** The standard size of the selected symbol, and the size it takes now (m). */
  @property({ attribute: false }) standardSize: [number, number] | null = null;
  /** The box of the selected symbol's GLB model; null: none, or not shown yet. */
  @property({ attribute: false }) modelBox: ModelBoxInfo | null = null;
  @property({ attribute: false }) size: [number, number] | null = null;
  @property({ attribute: false }) gridStep = 1;
  @property({ attribute: false }) snap = true;
  /** How many symbols are selected together, and how many overlap another one. */
  @property({ attribute: false }) selectedCount = 0;
  @property({ attribute: false }) overlaps = 0;

  /** Sections folded (true) or unfolded (false) by the user; absent, as they open. */
  @state() private folded: Record<string, boolean> = {};
  /** The atelier's name emptied: not told until it has one. */
  @state() private nameEmptied = false;

  override render(): TemplateResult {
    const { tab, side, open, width } = this.prefs;
    return html`
      <div class="dock dock--${side}">
        ${open
          ? html`<section class="panel" id="panel" role="tabpanel" aria-label=${localize(TABS[tab])} style="width: ${width}px">
              <div
                class="edge"
                role="separator"
                tabindex="0"
                aria-orientation="vertical"
                aria-label=${localize(MSG.edit.resize)}
                aria-valuemin=${EDIT_PANEL_WIDTH_MIN}
                aria-valuemax=${EDIT_PANEL_WIDTH_MAX}
                aria-valuenow=${width}
                title=${localize(MSG.edit.resize)}
                @pointerdown=${this.startResize}
                @keydown=${this.onEdgeKey}
              ></div>
              <div class="head">
                <ix-typography format="h4">${localizeDir(TABS[tab])}</ix-typography>
                <ix-icon-button
                  ghost
                  size="16"
                  icon="swap-left-right"
                  title=${localize(MSG.edit.swapSide)}
                  @click=${() => this.setPrefs({ side: side === 'right' ? 'left' : 'right' })}
                ></ix-icon-button>
                <ix-icon-button
                  ghost
                  size="16"
                  icon="close"
                  title=${localize(MSG.edit.closePanel)}
                  @click=${() => this.setPrefs({ open: false })}
                ></ix-icon-button>
              </div>
              <div class="body">${this.renderTab(tab)}</div>
            </section>`
          : nothing}
        <div class="tabs" role="tablist" aria-orientation="vertical">
          ${EDIT_PANEL_TABS.map((t) => {
            const active = open && t === tab;
            return html`<button
              type="button"
              role="tab"
              class="tab ${active ? 'tab--active' : ''}"
              aria-selected=${active ? 'true' : 'false'}
              aria-controls="panel"
              @click=${() => this.setPrefs({ tab: t, open: !active })}
            >
              ${localizeDir(TABS[t])}
            </button>`;
          })}
        </div>
      </div>
    `;
  }

  private renderTab(tab: EditPanelTab): TemplateResult {
    switch (tab) {
      case 'symbol':
        return this.renderSymbol();
      case 'layout':
        return html`<mf-layout-panel
          .toPlace=${this.machines.filter((m) => m.toPlace && !m.hidden)}
          .step=${this.gridStep}
          .snap=${this.snap}
          .selected=${this.selectedCount}
          .overlaps=${this.overlaps}
          @wui:layout=${(e: CustomEvent<unknown>) => this.emit('layout', e.detail)}
        ></mf-layout-panel>`;
      case 'zones':
        return html`<mf-zones-panel
          .zones=${this.zones}
          .machines=${this.machines}
          .selected=${this.zoneId}
          .draft=${this.zoneDraft}
          @wui:zones=${(e: CustomEvent<unknown>) => this.emit('zones', e.detail)}
        ></mf-zones-panel>`;
      case 'atelier':
        return this.renderAtelier();
      case 'display':
        return this.renderDisplay();
      case 'library':
        return this.renderLibrary();
      default:
        return this.renderFile();
    }
  }

  private renderSymbol(): TemplateResult {
    const m = this.machine;
    if (!m) return html`<p class="hint">${localizeDir(MSG.edit.noSymbol)}</p>`;
    const form = (fields: string): TemplateResult => html`<mf-symbol-form
      fields=${fields}
      .machine=${m}
      .siblings=${this.machines}
      .zones=${this.zones}
      .standard=${this.standardSize}
      .size=${this.size}
      @wui:symbol-patch=${(e: CustomEvent<Partial<MachineDef>>) => this.emit('symbol-patch', e.detail)}
    ></mf-symbol-form>`;
    const mapping = this.mappings.find((x) => x.id === m.stateMappingId)?.name;
    const params = (m.kpis ?? []).length;
    const kpis = (m.kpiCalcs ?? []).length;
    return html`
      ${this.section('identity', MSG.machineDialog.identity, form('identity'))}
      ${this.section('place', MSG.layout.position, form('place'))}
      ${this.section('look', MSG.machineDialog.appearance, form('look'))}
      ${this.section(
        'state',
        MSG.edit.stateData,
        html`${mapping ? html`<div class="line"><span>${localizeDir(MSG.edit.mapping)}</span><b>${mapping}</b></div>` : nothing}
          ${this.dialogButton(MSG.edit.editState, DIALOG_TAB.state)}`
      )}
      ${this.animations ? this.section('animations', MSG.edit.animations, this.renderAnimations(this.animations)) : nothing}
      ${this.animations && this.animations.clips.length > 0
        ? this.section('value-animations', MSG.valueAnim.title, this.renderValueAnimations(this.animations), false)
        : nothing}
      ${this.modelBox
        ? this.section(
            'model-box',
            MSG.modelBox.title,
            html`<mf-model-box
              .info=${this.modelBox}
              @wui:model-box=${(e: CustomEvent<unknown>) => this.emit('model-box', e.detail)}
            ></mf-model-box>`,
            false
          )
        : nothing}
      ${this.section(
        'params',
        MSG.edit.paramsKpi,
        html`<div class="line"><span>${localizeDir(MSG.machineDialog.tabParams)}</span><b>${params}</b></div>
          <div class="line"><span>${localizeDir(MSG.machineDialog.tabKpi)}</span><b>${kpis}</b></div>
          ${this.dialogButton(MSG.edit.editParams, DIALOG_TAB.params)} ${this.dialogButton(MSG.edit.editKpi, DIALOG_TAB.kpi)}`,
        false
      )}
      <div class="actions">
        ${this.dialogButton(MSG.edit.allSettings, DIALOG_TAB.general)}
        ${this.command('delete-symbol', MSG.edit.deleteSymbol, 'trashcan')}
      </div>
    `;
  }

  private renderAnimations(info: ModelAnimationsInfo): TemplateResult {
    if (info.clips.length === 0) return html`<p class="hint">${localizeDir(MSG.edit.animNone)}</p>`;
    return html`<p class="hint">${localizeDir(MSG.edit.animHint)}</p>
      <mf-state-animations
        .clips=${info.clips.filter((c) => !(c in info.ranges))}
        .states=${info.states}
        .chosen=${info.chosen}
        .trying=${info.trying}
        @wui:animation=${(e: CustomEvent<unknown>) => this.emit('animation', e.detail)}
        @wui:try=${(e: CustomEvent<string | null>) => this.emit('try', e.detail)}
      ></mf-state-animations>`;
  }

  private renderValueAnimations(info: ModelAnimationsInfo): TemplateResult {
    return html`<mf-value-animations
      .clips=${info.clips}
      .ranges=${info.ranges}
      .dps=${info.clipDps}
      .values=${info.clipValues}
      .trying=${info.tryingValue}
      @wui:value-animation=${(e: CustomEvent<unknown>) => this.emit('value-animation', e.detail)}
      @wui:clip-dp=${(e: CustomEvent<unknown>) => this.emit('clip-dp', e.detail)}
      @wui:try-value=${(e: CustomEvent<unknown>) => this.emit('try-value', e.detail)}
    ></mf-value-animations>`;
  }

  private renderAtelier(): TemplateResult {
    const form = (fields: string): TemplateResult => html`<mf-building-form
      fields=${fields}
      .building=${this.building}
      @wui:building=${(e: CustomEvent<Partial<BuildingConfig>>) => this.emit('building', e.detail)}
    ></mf-building-form>`;
    return html`
      ${this.section(
        'name',
        MSG.edit.atelierName,
        html`<ix-input
          label=${localize(MSG.machineDialog.fieldName)}
          class=${this.nameEmptied ? 'ix-invalid' : ''}
          invalid-text=${this.nameEmptied ? localize(MSG.machineDialog.nameRequired) : ''}
          .value=${this.nameEmptied ? '' : this.atelierName}
          @valueChange=${(e: CustomEvent<string>) => this.onName(String(e.detail))}
        ></ix-input>`,
        false
      )}
      ${this.section('building', MSG.edit.building, form('building'))}
      ${this.section('sky', MSG.buildingDialog.sky, form('sky'))}
      ${this.section(
        'opening',
        MSG.edit.opening,
        html`<p class="hint">${localizeDir(MSG.edit.openingHint)}</p>
          ${this.command('opening', MSG.edit.editOpening)}`,
        false
      )}
    `;
  }

  private renderDisplay(): TemplateResult {
    return html`
      ${this.section(
        'floor-marks',
        MSG.edit.floorMarks,
        html`<ix-select
            label=${localize(MSG.edit.floorMarksShown)}
            .value=${this.floorMarks}
            @valueChange=${(e: CustomEvent<string | string[]>) => {
              const mode = String(e.detail) as FloorMarks;
              // An emptied select, or the value it already shows (ix-select may announce it).
              if (FLOOR_MARKS[mode] && mode !== this.floorMarks) this.emit('floor-marks', mode);
            }}
          >
            ${(Object.keys(FLOOR_MARKS) as FloorMarks[]).map(
              (mode) => html`<ix-select-item label=${localize(FLOOR_MARKS[mode])} value=${mode}></ix-select-item>`
            )}
          </ix-select>
          <div class="line">
            <span>${localizeDir(MSG.edit.floorCurtain)}</span>
            <ix-toggle
              hide-text
              aria-label=${localize(MSG.edit.floorCurtain)}
              .checked=${this.floorCurtain}
              ?disabled=${this.floorMarks === 'off'}
              @checkedChange=${(e: CustomEvent<boolean>) => {
                if (e.detail !== this.floorCurtain) this.emit('floor-curtain', e.detail);
              }}
            ></ix-toggle>
          </div>
          <p class="hint">${localizeDir(MSG.edit.floorMarksHint)}</p>
          <p class="hint">${localizeDir(MSG.edit.togglesHint)}</p>`
      )}
      ${this.section(
        'mappings',
        MSG.view.stateMappings,
        html`${this.mappings.map(
            (m) => html`<div class="line"><span>${m.name}</span></div>`
          )}
          ${this.command('mappings', MSG.edit.editMappings)}`
      )}
    `;
  }

  private renderLibrary(): TemplateResult {
    const list = (resources: GlbResource[]): TemplateResult =>
      resources.length === 0
        ? html`<p class="hint">${localizeDir(MSG.edit.libraryEmpty)}</p>`
        : html`${resources.map((r) => html`<div class="line"><span>${r.name}</span></div>`)}`;
    return html`
      ${this.section('glb', MSG.graphicsCatalog.tabGlb, list(this.glbResources))}
      ${this.section('billboards', MSG.graphicsCatalog.tabBillboards, list(this.billboardResources), false)}
      <div class="actions">${this.command('catalog', MSG.edit.openCatalog, 'box-open')}</div>
    `;
  }

  private renderFile(): TemplateResult {
    return html`
      ${this.section(
        'json',
        MSG.edit.importExport,
        html`${this.command('import', MSG.view.importAtelier, 'download')}
        ${this.command('export', MSG.view.exportAtelier, 'upload')}`
      )}
      ${this.section(
        'delete',
        MSG.view.delete,
        html`<p class="hint">${localizeDir(MSG.edit.deleteHint)}</p>
          ${this.command('delete-atelier', MSG.edit.deleteAtelier, 'trashcan')}`,
        false
      )}
    `;
  }

  private section(id: string, label: MultiLangString, content: TemplateResult, opened = true): TemplateResult {
    return html`<ix-blind
      variant="outline"
      label=${localize(label)}
      .collapsed=${this.folded[id] ?? !opened}
      @collapsedChange=${(e: CustomEvent<boolean>) => (this.folded = { ...this.folded, [id]: e.detail })}
    >
      <div class="fields">${content}</div>
    </ix-blind>`;
  }

  private command(command: EditCommand, label: MultiLangString, icon?: string): TemplateResult {
    return html`<ix-button variant="secondary" icon=${icon ?? nothing} @click=${() => this.emit('command', command)}
      >${localize(label)}</ix-button
    >`;
  }

  private dialogButton(label: MultiLangString, tab: number): TemplateResult {
    return html`<ix-button variant="secondary" @click=${() => this.emit('symbol-dialog', tab)}>${localize(label)}</ix-button>`;
  }

  private onName(name: string): void {
    this.nameEmptied = name.trim() === '';
    if (!this.nameEmptied && name !== this.atelierName) this.emit('rename', name);
  }

  private readonly startResize = (down: PointerEvent): void => {
    if (down.button !== 0) return;
    down.preventDefault();
    const start = this.prefs.width;
    const towards = this.prefs.side === 'right' ? -1 : 1;
    const move = (e: PointerEvent): void => this.setPrefs({ width: start + towards * (e.clientX - down.clientX) }, false);
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      this.setPrefs({});
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  private readonly onEdgeKey = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const wider = (e.key === 'ArrowLeft') === (this.prefs.side === 'right');
    this.setPrefs({ width: this.prefs.width + (wider ? WIDTH_KEY_STEP : -WIDTH_KEY_STEP) });
  };

  private setPrefs(change: Partial<EditPanelPrefs>, done = true): void {
    const prefs = { ...this.prefs, ...change };
    prefs.width = Math.round(Math.min(EDIT_PANEL_WIDTH_MAX, Math.max(EDIT_PANEL_WIDTH_MIN, prefs.width)));
    this.emit('panel', { prefs, done });
  }

  private emit(name: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(`wui:${name}`, { detail }));
  }
}

// eslint-disable-next-line max-lines-per-function -- single stylesheet literal
function panelStyles() {
  return css`
    :host {
      display: block;
      pointer-events: none;
      color: var(--theme-color-std-text);
    }
    .dock {
      display: flex;
      align-items: flex-start;
      height: 100%;
    }
    .dock--left {
      flex-direction: row-reverse;
    }
    .panel {
      position: relative;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      max-width: 100%;
      min-width: 0;
      max-height: 100%;
      pointer-events: auto;
      background: var(--theme-color-2);
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: var(--theme-default-border-radius);
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.45);
    }
    .edge {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 0.5rem;
      cursor: ew-resize;
      touch-action: none;
    }
    .dock--right .edge {
      left: -0.25rem;
    }
    .dock--left .edge {
      right: -0.25rem;
    }
    .edge:hover,
    .edge:focus-visible {
      outline: none;
      background: color-mix(in srgb, var(--theme-color-primary) 45%, transparent);
    }
    .head {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.5rem 0.5rem 0.25rem 0.75rem;
    }
    .head ix-typography {
      flex: 1;
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      min-height: 0;
      overflow-y: auto;
      padding: 0.25rem 0.75rem 0.75rem;
    }
    .body > * {
      flex-shrink: 0;
    }
    .fields,
    .actions {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .fields ix-input,
    .fields ix-button,
    .actions ix-button {
      width: 100%;
    }
    .line {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .line span {
      color: var(--theme-color-soft-text);
    }
    .hint {
      margin: 0;
      color: var(--theme-color-soft-text);
    }
    .tabs {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      flex-shrink: 0;
      box-sizing: border-box;
      max-height: 100%;
      overflow-y: auto;
      scrollbar-width: none;
      padding: 0.5rem 0;
      pointer-events: auto;
    }
    .tab {
      appearance: none;
      width: 2rem;
      padding: 0.6rem 0;
      font: inherit;
      flex-shrink: 0;
      writing-mode: vertical-rl;
      line-height: 2rem;
      white-space: nowrap;
      cursor: pointer;
      color: var(--theme-color-soft-text);
      background: var(--theme-color-2);
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: var(--theme-default-border-radius);
    }
    .tab:hover {
      color: var(--theme-color-std-text);
    }
    .tab:focus-visible {
      outline: 1px solid var(--theme-color-focus-bdr);
      outline-offset: 1px;
    }
    .tab--active,
    .tab--active:hover {
      font-weight: 600;
      color: var(--theme-color-primary--contrast);
      background: var(--theme-color-primary);
      border-color: var(--theme-color-primary);
    }
  `;
}
