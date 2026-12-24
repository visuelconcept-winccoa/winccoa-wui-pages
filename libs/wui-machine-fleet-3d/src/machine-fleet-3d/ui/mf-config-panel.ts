// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Right-hand drawer for the Machine Fleet 3D page.
 *
 * Holds the machine list (search field on top, one compact row per machine with focus / edit / delete actions),
 * grouped by zone when the atelier has zones (machine-groups.ts): a section per zone that folds, its counts of faults,
 * stops, production and not connected in its header, a button that frames it; the machines in no zone last. A search
 * shows every group that has a match, unfolded. The
 * atelier is configured in the edit panel (`mf-edit-panel`); per-machine
 * editing opens `mf-machine-dialog`. This component only lists and emits intent
 * — the page owns the source of truth.
 *
 * iX components are registered globally by the app shell (used as bare tags).
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import { LitElement, css, html, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  BUILTIN_STATES,
  DISCONNECTED_LABEL,
  DEFAULT_STATE_MAPPINGS,
  isDisconnected,
  machineStateLook,
  type FleetStats,
  type MachineDef,
  type StateDef,
  type StateMapping,
  type Zone
} from '../types.js';
import { NO_ZONE, groupByZone, type MachineGroup } from '../machine-groups.js';
import '@visuelconcept-winccoa/wui-kit/ui/wui-confirm-dialog.js';
import {
  MSG,
  confirmDeleteMachineMsg,
  localize,
  localizeDir,
  machineTypeLabel,
  machinesCountMsg
} from '../i18n.js';

/** The counts of a group's header, in the order and colours of the zones' names on the floor. */
const STAT_KINDS: { kind: keyof FleetStats; word: () => string }[] = [
  { kind: 'fault', word: () => localize(MSG.view.statFault) },
  { kind: 'stop', word: () => localize(MSG.view.statStop) },
  { kind: 'production', word: () => localize(MSG.view.statProduction) },
  { kind: 'offline', word: () => DISCONNECTED_LABEL }
];

export type { DisplayConfig } from '../types.js';

/** Machine-list sort priority of the built-in states: alert → stopped → production → maintenance. */
const STATE_ORDER: Record<string, number> = { warn: 0, stop: 1, ok: 2, maint: 3 };
/** Declared states sort after the built-in ones: non-producing first, in their order, then producing. */
const DECLARED_RANK = 10;
const RUNNING_RANK = 50;

interface IxValueEvent {
  detail: string | number;
}

@customElement('mf-config-panel')
export class MfConfigPanel extends LitElement {
  static override readonly styles = [IXCoreStyles, panelStyles()];

  @property({ attribute: false }) machines: MachineDef[] = [];
  /** States of the atelier (label, colour, producing), from its mappings. */
  @property({ attribute: false }) states: StateDef[] = BUILTIN_STATES;
  /** The atelier's state mappings: a row's colour and state label are its machine's own mapping's. */
  @property({ attribute: false }) mappings: StateMapping[] = DEFAULT_STATE_MAPPINGS;
  /** When false, edit/delete/add are hidden and the row action becomes view-only. */
  @property({ type: Boolean }) canEdit = true;
  /**
   * List only (the embeddable view): rows focus their machine, nothing else — no
   * view/edit/delete action per row, no Add. Overrides `canEdit`.
   */
  @property({ type: Boolean, attribute: 'list-only' }) listOnly = false;
  /** The atelier's zones: the list is grouped by them (none: one flat list). */
  @property({ attribute: false }) zones: Zone[] = [];
  /** Keys of the groups folded (zone ids, {@link NO_ZONE}); the page keeps them, told by `wui:fold`. */
  @property({ attribute: false }) folded: string[] = [];

  @state() private query = '';
  @state() private confirmId: string | null = null;

  override render(): TemplateResult {
    return html`
      <div class="panel">${this.renderMachineSection()}</div>
      ${this.renderConfirm()}
    `;
  }

  private renderConfirm(): TemplateResult {
    if (!this.confirmId) return html``;
    const m = this.machines.find((x) => x.id === this.confirmId);
    return html`
      <wui-confirm-dialog
        heading=${localize(MSG.configPanel.deleteMachineHeading)}
        message=${confirmDeleteMachineMsg(m?.name ?? '')}
        @wui:confirm=${this.confirmDelete}
        @wui:cancel=${() => (this.confirmId = null)}
      ></wui-confirm-dialog>
    `;
  }

  private renderMachineSection(): TemplateResult {
    const filtered = this.filteredMachines();
    const groups = this.zones.length > 0 ? groupByZone(filtered, this.zones, this.states) : null;
    return html`
      <section class="machines">
        <div class="section-head">
          <span class="section-title">${machinesCountMsg(filtered.length, this.machines.length)}</span>
          ${groups && groups.length > 1 && !this.query.trim() ? this.renderFoldAll(groups) : ''}
        </div>
        <ix-input
          class="search"
          placeholder=${localize(MSG.configPanel.searchMachine)}
          .value=${this.query}
          @valueChange=${(e: IxValueEvent) => (this.query = String(e.detail))}
        >
          <ix-icon name="search" slot="input-start"></ix-icon>
        </ix-input>
        <div class="list">
          ${groups ? groups.map((g) => this.renderGroup(g)) : filtered.map((m) => this.renderRow(m))}
        </div>
        ${this.canEdit && !this.listOnly
          ? html`<ix-button class="add" variant="secondary" @click=${this.emitAdd}>
              <ix-icon name="plus" slot="icon"></ix-icon>${localizeDir(MSG.configPanel.addMachine)}
            </ix-button>`
          : ''}
      </section>
    `;
  }

  /** One button folds every group, or unfolds them all when every one is folded. */
  private renderFoldAll(groups: MachineGroup[]): TemplateResult {
    const allFolded = groups.every((g) => this.folded.includes(g.key));
    return html`<ix-icon-button
      ghost
      size="16"
      icon=${allFolded ? 'chevron-down' : 'chevron-up'}
      title=${localize(allFolded ? MSG.configPanel.unfoldAll : MSG.configPanel.foldAll)}
      @click=${() => this.emitFold(allFolded ? [] : groups.map((g) => g.key))}
    ></ix-icon-button>`;
  }

  /** A zone's section: its header (fold, colour, name, counts, frame) and, unfolded, its rows. */
  private renderGroup(g: MachineGroup): TemplateResult {
    // A search shows what it found, folded or not.
    const open = this.query.trim() !== '' || !this.folded.includes(g.key);
    const name = g.zone?.name ?? localize(MSG.configPanel.noZone);
    return html`
      <div class="group">
        <div
          class="group-head"
          role="button"
          tabindex="0"
          aria-expanded=${open ? 'true' : 'false'}
          @click=${() => this.toggleFold(g.key)}
          @keydown=${(e: KeyboardEvent) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            this.toggleFold(g.key);
          }}
        >
          <ix-icon class="chevron" name=${open ? 'chevron-down-small' : 'chevron-right-small'} size="16"></ix-icon>
          <span class="swatch ${g.zone ? '' : 'swatch--none'}" style=${g.zone ? `--z:${g.zone.color}` : ''}></span>
          <span class="group-name" title=${name}>${name}</span>
          <span class="counts">${STAT_KINDS.filter(({ kind }) => g.stats[kind] > 0).map(
            ({ kind, word }) => html`<span class="count count--${kind}" title=${`${g.stats[kind]} ${word()}`}>${g.stats[kind]}</span>`
          )}</span>
          <span class="group-total">${g.machines.length}</span>
          ${g.zone
            ? html`<ix-icon-button
                ghost
                size="16"
                icon="zoom-in"
                title=${localize(MSG.configPanel.frameZone)}
                @click=${(e: Event) => {
                  e.stopPropagation();
                  this.dispatchEvent(new CustomEvent('wui:zone', { detail: { id: g.key }, bubbles: true, composed: true }));
                }}
              ></ix-icon-button>`
            : ''}
        </div>
        ${open ? html`<div class="group-rows">${g.machines.map((m) => this.renderRow(m))}</div>` : ''}
      </div>
    `;
  }

  private toggleFold(key: string): void {
    if (this.query.trim()) return;
    this.emitFold(this.folded.includes(key) ? this.folded.filter((k) => k !== key) : [...this.folded, key]);
  }

  private emitFold(folded: string[]): void {
    this.dispatchEvent(new CustomEvent('wui:fold', { detail: { folded }, bubbles: true, composed: true }));
  }

  private renderRow(m: MachineDef): TemplateResult {
    const { color, label } = machineStateLook(this.mappings, m);
    return html`
      <div
        class="row"
        @click=${() =>
          this.dispatchEvent(
            new CustomEvent('wui:focus', { detail: { id: m.id }, bubbles: true, composed: true })
          )}
      >
        <span class="dot" style="background:${color}"></span>
        <span class="row-text">
          <span class="row-name">${m.name}</span>
          <span class="row-sub">${machineTypeLabel(m.type)}${m.loc ? ` · ${m.loc}` : ''}</span>
        </span>
        ${m.toPlace
          ? html`<span class="to-place" title=${localize(MSG.toPlace.hint)}>${localize(MSG.toPlace.label)}</span>`
          : ''}
        ${m.hidden ? this.renderHidden(m) : ''}
        <span class="badge" style="--c:${color}">${label}</span>
        ${this.listOnly ? '' : this.renderRowActions(m)}
      </div>
    `;
  }

  /** Crossed eye on a machine hidden from the scene; in edit, a click shows it again (#280). */
  private renderHidden(m: MachineDef): TemplateResult {
    if (!this.canEdit || this.listOnly) {
      return html`<ix-icon class="hidden-mark" name="eye-cancelled" size="16" title=${localize(MSG.configPanel.hidden)}></ix-icon>`;
    }
    return html`<ix-icon-button
      ghost
      size="16"
      icon="eye-cancelled"
      title=${localize(MSG.configPanel.showAgain)}
      @click=${(e: Event) => {
        e.stopPropagation();
        this.dispatchEvent(new CustomEvent('wui:show', { detail: { id: m.id }, bubbles: true, composed: true }));
      }}
    ></ix-icon-button>`;
  }

  private renderRowActions(m: MachineDef): TemplateResult {
    return html`
      <ix-icon-button
        ghost
        size="16"
        icon=${this.canEdit ? 'pen' : 'eye'}
        title=${this.canEdit ? localize(MSG.configPanel.edit) : localize(MSG.configPanel.viewOnly)}
        @click=${(e: Event) => this.onEdit(e, m.id)}
      ></ix-icon-button>
      ${this.canEdit
        ? html`<ix-icon-button
            ghost
            size="16"
            icon="trashcan"
            title=${localize(MSG.configPanel.delete)}
            @click=${(e: Event) => this.onDelete(e, m.id)}
          ></ix-icon-button>`
        : ''}
    `;
  }

  private filteredMachines(): MachineDef[] {
    const q = this.query.trim().toLowerCase();
    const list = q
      ? this.machines.filter((m) =>
          `${m.name} ${machineTypeLabel(m.type)} ${m.loc ?? ''}`.toLowerCase().includes(q)
        )
      : this.machines;
    // Disconnected machines first (priority over every state), then by severity:
    // alert (warn) → stopped → production (ok) → maintenance.
    return [...list].sort((a, b) => this.rank(a) - this.rank(b));
  }

  private rank(m: MachineDef): number {
    if (isDisconnected(m)) return -1;
    const builtin = STATE_ORDER[m.state];
    if (builtin !== undefined) return builtin;
    const i = this.states.findIndex((s) => s.key === m.state);
    if (i < 0) return RUNNING_RANK * 2;
    return (this.states[i].running ? RUNNING_RANK : DECLARED_RANK) + i;
  }

  private onEdit(e: Event, id: string): void {
    e.stopPropagation();
    this.dispatchEvent(
      new CustomEvent('wui:edit', { detail: { id }, bubbles: true, composed: true })
    );
  }

  private onDelete(e: Event, id: string): void {
    e.stopPropagation();
    this.confirmId = id;
  }

  private confirmDelete(): void {
    const id = this.confirmId;
    this.confirmId = null;
    if (!id) return;
    this.dispatchEvent(
      new CustomEvent('wui:delete', { detail: { id }, bubbles: true, composed: true })
    );
  }

  private emitAdd(): void {
    this.dispatchEvent(new CustomEvent('wui:add', { bubbles: true, composed: true }));
  }
}

// eslint-disable-next-line max-lines-per-function -- single stylesheet literal
function panelStyles() {
  return css`
    :host {
      display: block;
      height: 100%;
      overflow-y: auto;
      color: var(--theme-color-std-text);
    }
    .panel {
      padding: 0.75rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
      height: 100%;
      box-sizing: border-box;
    }
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      min-height: 2rem;
      margin-bottom: 0.25rem;
    }
    .section-title {
      font-weight: 600;
      color: var(--theme-color-soft-text);
    }
    .group {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .group + .group {
      margin-top: 0.35rem;
    }
    .group-head {
      position: sticky;
      top: 0;
      z-index: 1;
      display: flex;
      align-items: center;
      gap: 0.4rem;
      min-height: 2.25rem;
      padding: 0 0.25rem;
      border-radius: var(--theme-default-border-radius);
      background: var(--theme-color-1);
      cursor: pointer;
      user-select: none;
    }
    .group-head:hover,
    .group-head:focus-visible {
      background: var(--theme-color-ghost--hover);
      outline: none;
    }
    .chevron {
      flex-shrink: 0;
      color: var(--theme-color-soft-text);
    }
    .swatch {
      flex-shrink: 0;
      width: 0.75rem;
      height: 0.75rem;
      border-radius: 0.15rem;
      background: var(--z);
    }
    .swatch--none {
      background: none;
      border: 1px dashed var(--theme-color-soft-bdr);
    }
    .group-name {
      flex: 1;
      min-width: 0;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .counts {
      display: inline-flex;
      gap: 0.25rem;
      flex-shrink: 0;
    }
    .count {
      min-width: 1.1rem;
      padding: 0 0.3rem;
      border-radius: 0.6rem;
      font-size: 0.68rem;
      font-weight: 700;
      line-height: 1.1rem;
      text-align: center;
      color: var(--c);
      border: 1px solid var(--c);
      background: color-mix(in srgb, var(--c) 16%, transparent);
    }
    .count--fault {
      --c: var(--theme-color-alarm);
    }
    .count--stop {
      --c: var(--theme-color-warning);
    }
    .count--production {
      --c: var(--theme-color-success);
    }
    .count--offline {
      --c: var(--theme-color-neutral);
    }
    .group-total {
      flex-shrink: 0;
      min-width: 1.5rem;
      text-align: right;
      font-size: 0.75rem;
      color: var(--theme-color-soft-text);
    }
    .group-rows {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding-left: 0.5rem;
    }
    .toggles {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0.3rem 0;
      cursor: pointer;
    }
    .toggle-label {
      flex: 1;
    }
    .machines {
      display: flex;
      flex-direction: column;
      min-height: 0;
      flex: 1;
    }
    .search {
      margin-bottom: 0.5rem;
    }
    .list {
      flex: 1;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.35rem 0.5rem;
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: var(--theme-default-border-radius);
      background: var(--theme-color-2);
      cursor: pointer;
    }
    .row:hover {
      border-color: var(--theme-color-primary);
    }
    .row .dot {
      width: 0.7rem;
      height: 0.7rem;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .row-text {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .row-name {
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .row-sub {
      font-size: 0.72rem;
      color: var(--theme-color-soft-text);
    }
    .badge {
      flex-shrink: 0;
      padding: 0.1rem 0.45rem;
      border-radius: 0.7rem;
      font-size: 0.68rem;
      font-weight: 600;
      white-space: nowrap;
      color: var(--c, var(--theme-color-primary));
      border: 1px solid var(--c, var(--theme-color-primary));
      background: color-mix(in srgb, var(--c) 16%, transparent);
    }
    .hidden-mark {
      flex-shrink: 0;
      color: var(--theme-color-weak-text);
    }
    .to-place {
      flex-shrink: 0;
      padding: 0.1rem 0.45rem;
      border-radius: 0.3rem;
      font-size: 0.68rem;
      font-weight: 700;
      white-space: nowrap;
      color: var(--theme-color-std-text);
      border: 1px dashed var(--theme-color-warning);
      background: color-mix(in srgb, var(--theme-color-warning) 22%, transparent);
    }
    .add {
      margin-top: 0.5rem;
    }
  `;
}
