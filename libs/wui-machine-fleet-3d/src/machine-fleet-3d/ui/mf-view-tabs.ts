// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The bar of the saved views, managed the way GitHub does a project's: the atelier's views (for everyone), then the user's
 * own; the selected one has a menu (rename, default, update, delete) and "+" saves the current view, for the user or
 * for everyone. Knows nothing of the camera nor of the storage: it emits what the user asks, the atelier view does it.
 *
 * Events (detail): `wui:view-select` / `-update` / `-delete` / `-default` ({ id, scope }), `wui:view-rename`
 * ({ id, scope, name }), `wui:view-save` ({ scope }).
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { Viewpoint } from '../types.js';
import { MSG, localize } from '../i18n.js';

/** Viewpoints of the atelier, for everyone (role `views`), or the user's own (#60). */
export type VpScope = 'public' | 'mine';

export interface ViewRef {
  id: string;
  scope: VpScope;
}

@customElement('mf-view-tabs')
export class MfViewTabs extends LitElement {
  static override readonly styles = [
    IXCoreStyles,
    css`
      :host {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 0.25rem;
      }
      .group-icon {
        color: var(--theme-color-soft-text);
        margin: 0 0.2rem;
      }
      .rename {
        width: 11rem;
      }
      .danger {
        color: var(--theme-color-alarm-text);
      }
    `
  ];

  @property({ attribute: false }) publicViews: Viewpoint[] = [];
  @property({ attribute: false }) myViews: Viewpoint[] = [];
  /** Id of the view opened by default: for everyone, and for the user. */
  @property({ attribute: false }) publicDefault = '';
  @property({ attribute: false }) myDefault = '';
  /** The view selected last, or null. */
  @property({ attribute: false }) selected: ViewRef | null = null;
  /** The user may change the views for everyone. */
  @property({ type: Boolean }) canPublic = false;
  /** The user may have views of their own (not in a display-only view). */
  @property({ type: Boolean }) canMine = false;

  @state() private renaming = false;
  /** A view is being saved: once there and selected, its name is edited at once. */
  private naming = false;
  @query('.add') private addButton!: HTMLElement | null;
  @query('.add-menu') private addMenu!: (HTMLElement & { trigger?: unknown }) | null;
  @query('.rename') private renameInput!: HTMLInputElement | null;

  override render(): TemplateResult {
    return html`
      ${this.renderGroup(this.publicViews, 'public')} ${this.renderGroup(this.myViews, 'mine')}
      ${this.renderAdd()}
    `;
  }

  private renderGroup(views: Viewpoint[], scope: VpScope): TemplateResult | typeof nothing {
    if (views.length === 0) return nothing;
    const label = localize(scope === 'public' ? MSG.view.publicViews : MSG.view.myViews);
    return html`<ix-icon class="group-icon" name=${scope === 'public' ? 'eye' : 'user'} title=${label}></ix-icon>
      ${views.map((vp) => this.renderView(vp, scope))}`;
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has('selected')) return;
    this.renaming = this.naming;
    this.naming = false;
  }

  protected override updated(changed: PropertyValues): void {
    // The dropdown takes the element that opens it, once rendered.
    if (this.addMenu && this.addMenu.trigger !== this.addButton) this.addMenu.trigger = this.addButton ?? undefined;
    if (changed.has('renaming') && this.renaming) {
      this.renameInput?.focus();
      this.renameInput?.select();
    }
  }

  private canWrite(scope: VpScope): boolean {
    return scope === 'mine' ? this.canMine : this.canPublic;
  }

  private isDefault(ref: ViewRef): boolean {
    return ref.id === (ref.scope === 'public' ? this.publicDefault : this.myDefault);
  }

  private renderView(vp: Viewpoint, scope: VpScope): TemplateResult {
    const active = this.selected?.id === vp.id && this.selected.scope === scope;
    if (active && this.renaming) {
      return html`<input
        class="rename"
        aria-label=${localize(MSG.view.rename)}
        .value=${vp.name}
        @keydown=${(e: KeyboardEvent) => this.onRenameKey(e, vp)}
        @blur=${() => this.commitRename(vp)}
      />`;
    }
    const ref: ViewRef = { id: vp.id, scope };
    const icon = this.isDefault(ref) ? 'star-filled' : undefined;
    const select = (): void => this.emit('select', ref);
    if (!active || !this.canWrite(scope)) {
      return html`<ix-button variant=${active ? 'primary' : 'secondary'} icon=${icon ?? nothing} aria-pressed=${active ? 'true' : 'false'} title=${localize(MSG.view.goToView)} @click=${select}>${vp.name}</ix-button>`;
    }
    return html`<ix-split-button
      class="selected"
      label=${vp.name}
      icon=${icon ?? nothing}
      split-icon="chevron-down-small"
      aria-label-split-icon-button=${localize(MSG.view.viewOptions)}
      .enableTopLayer=${true}
      @buttonClick=${select}
    >
      ${this.renderMenuItems(ref)}
    </ix-split-button>`;
  }

  private renderMenuItems(ref: ViewRef): TemplateResult {
    const setDefault = ref.scope === 'public' ? MSG.view.defaultForAll : MSG.view.defaultForMe;
    return html`
      <ix-dropdown-item icon="pen" label=${localize(MSG.view.rename)} @itemClick=${() => (this.renaming = true)}></ix-dropdown-item>
      <ix-dropdown-item
        icon=${this.isDefault(ref) ? 'star-filled' : 'star'}
        label=${localize(this.isDefault(ref) ? MSG.view.defaultRemove : setDefault)}
        @itemClick=${() => this.emit('default', ref)}
      ></ix-dropdown-item>
      <ix-dropdown-item icon="refresh" label=${localize(MSG.view.updateView)} @itemClick=${() => this.emit('update', ref)}></ix-dropdown-item>
      <ix-divider></ix-divider>
      <ix-dropdown-item class="danger" icon="trashcan" label=${localize(MSG.view.delete)} @itemClick=${() => this.emit('delete', ref)}></ix-dropdown-item>
    `;
  }

  private renderAdd(): TemplateResult | typeof nothing {
    if (!this.canMine && !this.canPublic) return nothing;
    return html`
      <ix-icon-button
        class="add"
        variant="subtle-tertiary"
        size="16"
        icon="plus"
        title=${localize(MSG.view.saveView)}
        aria-label=${localize(MSG.view.saveView)}
        aria-haspopup="menu"
      ></ix-icon-button>
      <ix-dropdown class="add-menu" placement="top-start" .enableTopLayer=${true}>
        ${this.canMine
          ? html`<ix-dropdown-item icon="user" label=${localize(MSG.view.saveForMe)} @itemClick=${() => this.save('mine')}></ix-dropdown-item>`
          : nothing}
        ${this.canPublic
          ? html`<ix-dropdown-item icon="eye" label=${localize(MSG.view.saveForAll)} @itemClick=${() => this.save('public')}></ix-dropdown-item>`
          : nothing}
      </ix-dropdown>
    `;
  }

  private save(scope: VpScope): void {
    this.naming = true;
    this.emit('save', { scope });
  }

  private onRenameKey(e: KeyboardEvent, vp: Viewpoint): void {
    if (e.key === 'Enter') this.commitRename(vp);
    else if (e.key === 'Escape') this.renaming = false;
  }

  /** Enter or a click elsewhere keeps the name typed; Escape has already closed the field. */
  private commitRename(vp: Viewpoint): void {
    if (!this.renaming || !this.selected) return;
    const name = this.renameInput?.value.trim() ?? '';
    this.renaming = false;
    if (name !== '' && name !== vp.name) this.emit('rename', { ...this.selected, name });
  }

  private emit(action: string, detail: object): void {
    this.dispatchEvent(new CustomEvent(`wui:view-${action}`, { detail, bubbles: true, composed: true }));
  }
}
