// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Machine Fleet 3D — Standalone page (WinCC OA WebUI Runtime).
 *
 * Shell + router for the multi-atelier 3D digital twin:
 *  - `/fleet-3d` → overview grid of ateliers (`mf-atelier-overview`)
 *  - `/fleet-3d/:atelier` → 3D view of one atelier (`mf-atelier-view`)
 *
 * Each atelier is persisted as one WinCC OA datapoint (auto-created DP type
 * `MachineFleet3D_Config`) via {@link FleetStore}. The route param `:atelier`
 * is delivered as the `atelier` attribute by the router (see
 * WebuiIXRoutesService.applyAttributes). Navigation uses RouterEvent so the
 * router recreates the element per route → clean WebGL lifecycle.
 *
 * Three.js is bundled into this page by `build:pages` (no CDN).
 */
import { RouterEvent } from '@wincc-oa/wui-models/events/router-event.js';
import '@wincc-oa/wui-ix-wrappers/wui-content-header/wui-content-header.js';
import '@wincc-oa/wui-oarxjs-context/components/wui-context-generator/wui-context-generator.js';
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import { LitElement, css, html, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { Subscription } from 'rxjs';
import { templateSeed } from './machine-fleet-3d/data/atelier-templates.js';
import { MSG, localizeDir } from './machine-fleet-3d/i18n.js';
import appSecurityRoles from './app-security.roles.json';
import { hasRole$, registerModuleRoles, type AppModuleRoles } from '@visuelconcept-winccoa/wui-kit/data/app-security.js';
import { canEditFleet, canEditFleet$ } from '@visuelconcept-winccoa/wui-kit/data/permissions.js';
import { FleetStore } from '@visuelconcept-winccoa/wui-fleet-core/data/fleet-store.js';
import { settingsCache } from '@visuelconcept-winccoa/wui-fleet-core/settings-cache.js';
import { landingAtelier } from '@visuelconcept-winccoa/wui-fleet-core/user-views.js';
import { MACHINE_LIVE_FIELDS } from '@visuelconcept-winccoa/wui-fleet-core/persisted.js';
import '@visuelconcept-winccoa/wui-fleet-core/fleet-settings-service.js';
// The page requires fleet-closures: its writes go through /api/fleet (not the embeddable fleet-view).
import '@visuelconcept-winccoa/wui-fleet-core/data/guarded-writes.js';
import type { Atelier, MachineDef } from '@visuelconcept-winccoa/wui-fleet-core/types.js';
import {
  AuditTrailWriter,
  auditDiff,
  auditSnapshot,
  type AuditRecord
} from '@visuelconcept-winccoa/wui-kit/data/audit-trail.js';
import { parseModuleSettings, type FleetModuleSettings } from '@visuelconcept-winccoa/wui-fleet-core/opening-view.js';
import './machine-fleet-3d/ui/mf-atelier-overview.js';
import './machine-fleet-3d/ui/mf-atelier-view.js';

/** Shared GxP audit DP for the whole fleet feature (atelier CRUD + the KPI / stop-cause sub-pages). */
const AUDIT_DP = 'AuditTrail_Fleet';
/** Application-Security module id of this page. */
const MODULE_ID = 'machine-fleet-3d';
/** Page header (context-generator) config — shared by the overview and the forbidden notice. */
const HEADER_CONFIG = {
  headerTitle: {
    context: 'translate',
    config: { 'en_US.utf8': 'Machine Fleet', 'fr.utf8': 'Machine Fleet', 'de_AT.utf8': 'Maschinenpark' }
  }
} as const;
/** Atelier config fields traced in the audit trail (old → new); camera viewpoints + live state excluded. */
const ATELIER_AUDIT_FIELDS = ['name', 'building', 'display', 'mappings', 'trsThresholds', 'modelAnimations', 'modelBoxes', 'valueAnimations', 'machines'] as const;

/** Project an atelier to its stable, auditable config (drops live machine state + camera viewpoints). */
function projectAtelier(a: Atelier): Record<string, unknown> {
  return {
    name: a.name,
    building: a.building,
    display: a.display,
    mappings: a.mappings,
    trsThresholds: a.trsThresholds ?? [],
    modelAnimations: a.modelAnimations ?? {},
    modelBoxes: a.modelBoxes ?? {},
    valueAnimations: a.valueAnimations ?? {},
    machines: a.machines.map((m) => projectMachine(m))
  };
}

/** A machine's config-only view (live runtime fields removed). */
function projectMachine(m: MachineDef): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(m)) {
    if (MACHINE_LIVE_FIELDS.has(key)) continue;
    // A KPI parameter's `value` is pushed live (its key/label/dp/unit are config).
    config[key] = key === 'kpis' && Array.isArray(value) ? value.map((k) => stripKpiValue(k)) : value;
  }
  return config;
}

/** Drop a KPI parameter's live `value`, keeping only its configuration. */
function stripKpiValue(kpi: unknown): unknown {
  if (!kpi || typeof kpi !== 'object') return kpi;
  const config: Record<string, unknown> = { ...(kpi as Record<string, unknown>) };
  delete config.value;
  return config;
}

/** Longest wait (ms) for the user's settings before choosing the default page (#60). */
const LANDING_WAIT_MS = 1500;
/**
 * The fleet was just left for a page of its own (an atelier, by the back arrow or the browser's; the
 * stop or KPI analysis, the non-worked days, a settings page of the site): the router builds a new
 * page element for the overview, so the "already landed" mark of the old one is lost. Kept here, it
 * stops the overview reached back from them from opening the default atelier again.
 */
let leftForFleetPage = false;

@customElement('wui-machine-fleet-3d')
export class WuiMachineFleet3d extends LitElement {
  static override readonly styles = [IXCoreStyles, shellStyles()];

  /** Route param `/fleet-3d/:atelier` → atelier id (overview when absent). */
  @property({ attribute: 'atelier' }) atelierId = '';

  @state() private ateliers: Atelier[] = [];
  /** `ateliers` holds every atelier (the overview), not only the one arrived on (winccoa-wui-pages#109). */
  private allRead = false;
  @state() private active: Atelier | null = null;
  /** Bumped to open the atelier view anew, on the atelier as saved now (#402, its « Reload »). */
  @state() private viewKey = 0;
  @state() private loading = true;
  @state() private offline = false;
  /** Edit permission (canPublish); combined with the 'edit' role grant below. */
  @state() private canEdit = canEditFleet();
  /** Application-Security grants (open until the admin assigns groups). */
  @state() private canView = true;
  @state() private roleEdit = true;
  @state() private roleAi = true;
  /** Public views and the welcome atelier for everyone (#278): a role of its own, e.g. for sysadmin. */
  @state() private roleViews = true;
  /** The module settings (#70: the default opening view of every atelier). */
  @state() private moduleSettings: FleetModuleSettings = parseModuleSettings('');

  private readonly store = new FleetStore();
  /** Traces atelier create/update/delete into the shared `AuditTrail_Fleet` DP. */
  private readonly audit = new AuditTrailWriter({ dpName: AUDIT_DP, itemType: 'Atelier' });
  /** The first arrival has been handled (a later visit of the overview stays there). */
  private landed = false;
  /** canPublish + Application-Security grant subscriptions. */
  private permSub = new Subscription();

  override connectedCallback(): void {
    super.connectedCallback();
    this.permSub = canEditFleet$().subscribe((allowed) => (this.canEdit = allowed));
    // Application Security: declare this module's roles and follow the grants.
    registerModuleRoles(appSecurityRoles as AppModuleRoles);
    this.permSub.add(hasRole$(MODULE_ID, 'view').subscribe((granted) => (this.canView = granted)));
    this.permSub.add(hasRole$(MODULE_ID, 'edit').subscribe((granted) => (this.roleEdit = granted)));
    this.permSub.add(hasRole$(MODULE_ID, 'ai').subscribe((granted) => (this.roleAi = granted)));
    this.permSub.add(hasRole$(MODULE_ID, 'views').subscribe((granted) => (this.roleViews = granted)));
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this.atelierId) leftForFleetPage = true;
    this.permSub.unsubscribe();
  }

  override render(): TemplateResult {
    if (!this.canView) return this.renderForbidden();
    if (this.atelierId) return this.renderDetail();
    return this.renderOverview();
  }

  protected override firstUpdated(_changed: PropertyValues): void {
    void this.refresh();
  }

  /** Body replaced by a notice when the 'view' role is assigned and not granted. */
  private renderForbidden(): TemplateResult {
    return html`
      <div class="page">
        <wui-context-generator .config=${HEADER_CONFIG}>
          <wui-content-header></wui-content-header>
        </wui-context-generator>
        <div class="forbidden">
          <ix-typography>${localizeDir(MSG.shell.roleForbidden)}</ix-typography>
        </div>
      </div>
    `;
  }

  private renderOverview(): TemplateResult {
    return html`
      <div class="page">
        <wui-context-generator .config=${HEADER_CONFIG}>
          <wui-content-header></wui-content-header>
        </wui-context-generator>
        <mf-atelier-overview
          .ateliers=${this.ateliers}
          .store=${this.store}
          .canEdit=${this.canEdit && this.roleEdit}
          .roleAi=${this.roleAi}
          ?offline=${this.offline}
          @wui:open=${(e: CustomEvent<{ id: string }>) => this.navigate(e.detail.id)}
          @wui:create=${(e: CustomEvent<{ name: string; id?: string; seed?: string }>) => this.onCreate(e.detail)}
          @wui:analyze=${() => this.goToFleetPage('/fleet-stops')}
          @wui:kpi=${() => this.goToFleetPage('/fleet-kpi')}
          @wui:closures=${() => this.goToFleetPage('/fleet-closures')}
          @wui:page=${(e: CustomEvent<{ path: string }>) => this.goToFleetPage(e.detail.path)}
        ></mf-atelier-overview>
      </div>
    `;
  }

  private renderDetail(): TemplateResult {
    if (this.loading) return html`<div class="loading"><ix-spinner></ix-spinner></div>`;
    if (!this.active) {
      return html`<div class="loading">
        <ix-typography>${localizeDir(MSG.shell.notFound)}</ix-typography>
        <ix-button @click=${() => this.back()}>${localizeDir(MSG.shell.back)}</ix-button>
      </div>`;
    }
    return html`${keyed(
      this.viewKey,
      html`<mf-atelier-view
        .atelier=${this.active}
        .store=${this.store}
        .canEdit=${this.canEdit && this.roleEdit}
        .roleAi=${this.roleAi}
        .canPublicViews=${this.canEdit && this.roleEdit && this.roleViews}
        .moduleSettings=${this.moduleSettings}
        @wui:save=${(e: CustomEvent<Atelier>) => this.onSave(e.detail)}
        @wui:reload=${() => void this.reloadActive()}
        @wui:remove=${(e: CustomEvent<{ reason?: string }>) => this.onRemoveActive(e.detail?.reason ?? '')}
        @wui:back=${() => this.back()}
      ></mf-atelier-view>`
    )}
    `;
  }

  private async refresh(): Promise<void> {
    this.loading = true;
    // Arriving on an atelier: its document alone (winccoa-wui-pages#109), not every atelier's.
    const [ateliers, settings] = await Promise.all([
      this.atelierId ? this.store.getAtelier(this.atelierId).then((a) => (a ? [a] : [])) : this.store.listAteliers(),
      this.store.readModuleSettings()
    ]);
    this.ateliers = ateliers;
    this.allRead = !this.atelierId;
    this.moduleSettings = settings;
    this.offline = this.store.offline;
    // Provision the audit-trail DP early (best-effort), but only with a real backend.
    if (!this.offline) void this.audit.ensure();
    if (this.atelierId) {
      this.active = this.ateliers.find((a) => a.id === this.atelierId) ?? null;
    } else {
      // Arriving at the fleet (not back from an atelier): the default page, if any (#60).
      const back = this.landed || leftForFleetPage;
      leftForFleetPage = false;
      const landing = back ? undefined : await this.landingPage();
      if (landing) {
        this.landed = true;
        this.loading = false;
        this.navigate(landing);
        return;
      }
      // The live states of the overview are the grid's own subscription (mf-atelier-overview): the page opens none
      // (winccoa-wui-pages#107, it used to follow the same datapoints a second time, unchecked).
    }
    this.landed = true;
    this.loading = false;
  }

  /** The user's own default page, else the public one (user settings loaded first). */
  private async landingPage(): Promise<string | undefined> {
    // Never hold the page: settings unreachable or slow, the public default page applies.
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, LANDING_WAIT_MS));
    const views = Promise.all([settingsCache.load('fleet-views'), settingsCache.load('fleet-ateliers')]);
    await Promise.race([views.catch(() => undefined), timeout]);
    return landingAtelier(this.ateliers);
  }

  /** Trace one atelier edit (best-effort, fire-and-forget); no-op in the offline demo. */
  private trace(record: AuditRecord): void {
    if (this.offline) return;
    void this.audit.write(record);
  }

  /** Backing datapoint of an atelier — the DPE impacted by the edit (audit "Élément"). */
  private dpeOf(a: Atelier): string {
    return a.dp ?? `MachineFleet3D_${a.id}`;
  }

  private async onCreate(detail: { name: string; id?: string; seed?: string }): Promise<void> {
    const atelier = await this.store.createAtelier(
      detail.name,
      templateSeed(detail.seed),
      detail.id
    );
    this.ateliers = [...this.ateliers, atelier];
    this.offline = this.store.offline;
    this.trace({
      action: 'CREATE',
      item: this.dpeOf(atelier),
      newval: auditSnapshot(projectAtelier(atelier), ATELIER_AUDIT_FIELDS)
    });
    this.navigate(atelier.id);
  }

  /** Delete the open atelier; the reason typed in the confirmation goes to the audit trail. */
  private async onRemoveActive(reason: string): Promise<void> {
    const active = this.active;
    if (!active) return;
    await this.store.deleteAtelier(active.id);
    this.ateliers = this.ateliers.filter((a) => a.id !== active.id);
    this.offline = this.store.offline;
    this.trace({
      action: 'DELETE',
      item: this.dpeOf(active),
      oldval: auditSnapshot(projectAtelier(active), ATELIER_AUDIT_FIELDS),
      reason
    });
    this.back();
  }


  /** The atelier view opened anew on the atelier as saved now (#402): someone else changed it. */
  private async reloadActive(): Promise<void> {
    // The open atelier alone is read again (winccoa-wui-pages#109).
    const fresh = await this.store.getAtelier(this.atelierId);
    const others = this.ateliers.filter((a) => a.id !== this.atelierId);
    this.ateliers = fresh ? [...others, fresh] : others;
    this.active = fresh ?? null;
    this.viewKey += 1;
  }

  private async onSave(atelier: Atelier): Promise<void> {
    // Capture the previous persisted atelier BEFORE the map() reassignment overwrites it.
    const before = this.ateliers.find((a) => a.id === atelier.id);
    await this.store.saveAtelier(atelier);
    this.ateliers = this.ateliers.map((a) => (a.id === atelier.id ? atelier : a));
    // One public default page at most (#60): the others drop their mark.
    if (atelier.landing && !before?.landing) await this.clearOtherLandings(atelier.id);
    this.offline = this.store.offline;
    if (!before) {
      this.trace({
        action: 'UPDATE',
        item: this.dpeOf(atelier),
        newval: auditSnapshot(projectAtelier(atelier), ATELIER_AUDIT_FIELDS)
      });
      return;
    }
    // Diff the projected config so live-state churn and camera viewpoints don't log spurious rows.
    const diff = auditDiff(projectAtelier(before), projectAtelier(atelier), ATELIER_AUDIT_FIELDS);
    if (diff) this.trace({ action: 'UPDATE', item: this.dpeOf(atelier), oldval: diff.old, newval: diff.new });
  }

  private async clearOtherLandings(keep: string): Promise<void> {
    // Arrived on an atelier, only it was read (winccoa-wui-pages#109): the others are read now, for their mark.
    if (!this.allRead) {
      const all = await this.store.listAteliers();
      this.ateliers = all.map((a) => this.ateliers.find((known) => known.id === a.id) ?? a);
      this.allRead = true;
    }
    for (const other of this.ateliers.filter((a) => a.id !== keep && a.landing)) {
      const cleared = { ...other, landing: undefined };
      await this.store.saveAtelier(cleared);
      this.ateliers = this.ateliers.map((a) => (a.id === other.id ? cleared : a));
    }
  }

  private navigate(id: string): void {
    this.dispatchEvent(new RouterEvent(`/fleet-3d/${id}`));
  }

  /** A page reached from the overview: coming back from it stays on the overview. */
  private goToFleetPage(path: string): void {
    leftForFleetPage = true;
    this.dispatchEvent(new RouterEvent(path));
  }

  private back(): void {
    this.dispatchEvent(new RouterEvent('/fleet-3d'));
  }
}

function shellStyles(): ReturnType<typeof css> {
  return css`
    :host {
      display: block;
      height: 100%;
      background: transparent;
    }
    .page {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .loading {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1rem;
      height: 100%;
    }
    .forbidden {
      display: flex;
      flex: 1;
      align-items: center;
      justify-content: center;
      color: var(--theme-color-soft-text);
    }
  `;
}
