// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * 3D view of a single atelier: the Three.js scene plus the integrated config UI
 * (building dialog, per-machine dialog with DP bindings, state-mapping dialog,
 * right drawer, detail card) and live datapoint binding.
 *
 * Driven by an `Atelier` object passed in by the page shell. Edits update local
 * working copies and emit a debounced `wui:save` carrying the full atelier; a
 * back button emits `wui:back`. The Three.js scene modules are reused as-is.
 *
 * Display-only mode (`display-only`, set by the public `<wui-fleet-3d-view>`
 * of src/fleet-view.ts — the SAME view, no second scene implementation): camera
 * navigation, live machine states, labels, machine selection and its detail
 * card, the machine list; no edit, no atelier management (rename / delete /
 * import / export / building / mappings / graphics catalog), no AI prompt, no
 * navigation away (no back button, no dashboard or custom links), never a
 * `wui:save` (the display toggles stay local). The stop-cause catalog then comes
 * from the host (`stopCauseCatalog`) instead of the store, so the view reads no
 * configuration datapoint itself. `hide-toolbar` / `hide-nav` hide the top bar
 * and the navigation pad + viewpoint bar (both modes); `fullscreen-button` adds
 * a full-screen toggle that emits `wui:fullscreen` (the embedding element
 * does the request), `fullscreenActive` picks its icon.
 *
 * Lifecycle: the WebGL scene, the resize / visibility observers and the live
 * `dpConnect` are created when the view is first rendered and released on
 * disconnect (`SceneController.dispose` → scene/dispose.ts, renderer disposed
 * and its context lost); a view connected again rebuilds them on a fresh canvas.
 */
import { OaRxJsApi } from '@etm-professional-control/oa-rx-js-api';
import { DashboardService } from '@wincc-oa/wui-dashboard-data/services/dashboard/dashboard.service.js';
import { RouterEvent } from '@wincc-oa/wui-models/events/router-event.js';
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { Subscription, filter, firstValueFrom } from 'rxjs';
import { container } from 'tsyringe';
import {
  buildDashboardSettings,
  buildMachineWidgets,
  isMachineWidget
} from '../data/dashboard-export.js';
import { AliAssetReader, type AliAssetInfo } from '../data/ali-assets.js';
import { normDp, toNumber } from '../data/dp-utils.js';
import type { FleetStore } from '../data/fleet-store.js';
import { authHeaders } from '../data/fleet-api.js';
import { loadSiteSymbols, type SiteSymbols } from '../data/site-symbols.js';
import { lineTable, translatedValue } from '@visuelconcept-winccoa/wui-fleet-core/lookup.js';
import { GroupedFollow, SharedFollowSet, isDpEmission } from '@visuelconcept-winccoa/wui-fleet-core/live-dps.js';
import { persistedAtelier } from '@visuelconcept-winccoa/wui-fleet-core/persisted.js';
import { livePlan, type DpTarget } from '../live-plan.js';
import {
  MSG,
  confirmDeleteAtelierMsg,
  localize,
  localizeDir,
  lockHolderMsg,
  lockLostMsg,
  machineTypeLabel,
  notSavedMsg,
  reloadAtelierLabel,
  remoteSaveMsg
} from '../i18n.js';
import { AtelierEditLock, remoteChange, stamped, type LockHolder } from '../data/atelier-lock.js';
import { uniqueName } from '../symbol-names.js';
import { BUILDING_KIT_BASE } from '../scene/building-kit.js';
import { SceneController } from '../scene/scene-controller.js';
import type { OtherSymbol, SymbolImport } from './mf-symbol-wizard.js';
import { applyImport } from '../symbol-import.js';
import {
  loadDefaultPage,
  loadUserViews,
  saveDefaultPage,
  saveUserViews,
  type UserAtelierViews
} from '@visuelconcept-winccoa/wui-fleet-core/user-views.js';

/** Viewpoints of the atelier, for everyone (role `edit`), or the user's own (#60). */
type VpScope = 'public' | 'mine';
import './mf-symbol-wizard.js';
import { causesFor } from '@visuelconcept-winccoa/wui-fleet-core/stop-catalogs.js';
import { liveState, refTargets, refValue, resolveMachine } from '@visuelconcept-winccoa/wui-fleet-core/state-eval.js';
import {
  DEFAULT_NAV_CORNER,
  DEFAULT_STATE_MAPPINGS,
  DEFAULT_TRS_THRESHOLDS,
  DISCONNECTED_LABEL,
  NO_DATA_STATE,
  KPI_TYPE_INFO,
  atelierStates,
  formatParamValue,
  formatStopCause,
  isRunningState,
  mappingStates,
  MAX_DASHBOARD_LINKS,
  appLinkHref,
  followMarkers,
  fleetStats,
  nextMarkerNumber,
  isDisconnected,
  placeMachine,
  resolveConnected,
  resolveDashboardMode,
  shownSlots,
  resolveTrsColor,
  stateColor,
  stateLabel,
  type Atelier,
  type DisplaySlot,
  type BuildingConfig,
  type DashboardOption,
  type DisplayConfig,
  type GlbResource,
  type Kpi,
  type Machine,
  type MachineDef,
  type PlacementMarker,
  type StateMapping,
  type StopCause,
  type StopCauseCatalog,
  type TrsThresholds,
  type Viewpoint
} from '../types.js';
import {
  loadDisplayPrefs,
  loadPersonalBubbles,
  loadViewPrefs,
  saveDisplayPrefs,
  savePersonalBubble,
  saveViewPrefs,
  type AtelierDisplayPrefs
} from '@visuelconcept-winccoa/wui-fleet-core/bubble-prefs.js';
import type { BubblePatch } from '../scene/label-manager.js';
import { currentUserName } from '@visuelconcept-winccoa/wui-fleet-core/fleet-settings-service.js';
import { settingsCache } from '@visuelconcept-winccoa/wui-fleet-core/settings-cache.js';
import {
  filterDimensions,
  isFilterActive,
  loadFleetFilter,
  loadStateFilter,
  matchesFilter,
  pruneFilter,
  saveFleetFilter,
  saveStateFilter,
  type FleetFilter
} from '@visuelconcept-winccoa/wui-fleet-core/filters.js';
import './mf-ai-prompt.js';
import './mf-building-dialog.js';
import './mf-opening-dialog.js';
import { OpeningReframe } from '../scene/opening-reframe.js';
import {
  parseModuleSettings,
  resolveOpeningView,
  type AtelierOpening,
  type FleetModuleSettings
} from '@visuelconcept-winccoa/wui-fleet-core/opening-view.js';
import './mf-config-panel.js';
import '@visuelconcept-winccoa/wui-kit/ui/wui-confirm-dialog.js';
import './mf-reason-dialog.js';
import './mf-graphics-catalog.js';
import './mf-filter-bar.js';
import './mf-machine-dashboard.js';
import './mf-machine-dialog.js';
import './mf-state-mapping-dialog.js';
import './mf-trs-thresholds-dialog.js';

interface DpEmission {
  dp: string[];
  value: unknown[];
}

const SAVE_DEBOUNCE_MS = 500;
/** Nobody looking at the view (tab hidden, view off screen) this long: its live data pauses (winccoa-wui-pages#109). */
const LIVE_PAUSE_MS = 30_000;
/** A reference that does not answer this long is taken as naming nothing: its machine is followed all the same. */
const REFS_WAIT_MS = 10_000;
/** A write of the atelier this soon after this view sent a save is that save (winccoa-wui-pages#109). */
const OWN_WRITE_MS = 15_000;
/** Delay (ms) after the last camera move before the viewer's camera is remembered: a glide (900 ms) has ended. */
const VIEW_SAVE_DELAY_MS = 1200;
/**
 * Live values re-render the view — counts, filter bar, machine list, detail card — at most this often: a value
 * a second for each of 1000 machines re-rendered it, and went over the 1000 machines, a thousand times a second.
 * The 3D scene gets each value at once (and draws them at its own pace).
 */
const LIVE_RENDER_MS = 200;
const ORBIT_STEP = 0.26;
const TILT_STEP = 0.18;
const ZOOM_IN = 0.85;
const ZOOM_OUT = 1.18;

/** Coerce a datapoint value (possibly array-wrapped) to a scalar for display. */
function scalarValue(raw: unknown): string | number {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (typeof v === 'number' || typeof v === 'string') return v;
  return v == null ? '' : String(v);
}

/** Serialise a value to a pretty JSON file and trigger a browser download. */
function downloadJson(data: unknown, filename: string): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Resolve a dashboard's MultiLangString name to a display label (any locale). */
function dashboardLabel(name: Record<string, string | undefined> | undefined, id: number): string {
  const label = name ? Object.values(name).find((v) => v != null && v !== '') : undefined;
  return label ?? `Dashboard ${id}`;
}

@customElement('mf-atelier-view')
export class MfAtelierView extends LitElement {
  static override readonly styles = [IXCoreStyles, viewStyles()];

  @property({ attribute: false }) atelier!: Atelier;
  @property({ attribute: false }) store: FleetStore | null = null;
  /** Combined edit grant (canPublish && 'edit' role), provided by the page shell. */
  @property({ type: Boolean }) canEdit = true;
  /** Application-Security 'ai' grant — gates the AI-assistant affordance. */
  @property({ type: Boolean }) roleAi = true;
  /** Grant to manage the public views and the welcome atelier for everyone (role `views`, #278). */
  @property({ type: Boolean }) canPublicViews = false;
  /** Display only (the embeddable view): no edit, no management, no navigation away, no save. */
  @property({ type: Boolean, attribute: 'display-only' }) displayOnly = false;
  /** Hide the top bar (title + toolbar). */
  @property({ type: Boolean, attribute: 'hide-toolbar' }) hideToolbar = false;
  /** Hide the navigation pad and the saved-viewpoint bar (mouse / touch navigation stays). */
  @property({ type: Boolean, attribute: 'hide-nav' }) hideNav = false;
  /** Show a full-screen toggle in the toolbar (emits `wui:fullscreen`). */
  @property({ type: Boolean, attribute: 'fullscreen-button' }) fullscreenButton = false;
  /** Whether the embedding element is full screen (icon of the toggle). */
  @property({ type: Boolean }) fullscreenActive = false;
  /** Display only: the stop-cause catalogues (#74), given by the host (null = read through the store). */
  @property({ attribute: false }) stopCauseCatalogs: StopCauseCatalog[] | null = null;
  /** The module settings (#70): the default opening view of every atelier. */
  @property({ attribute: false }) moduleSettings: FleetModuleSettings = parseModuleSettings('');

  @query('canvas') private canvasEl!: HTMLCanvasElement;
  @query('.overlay-layer') private overlayEl!: HTMLElement;
  @query('.viewport') private viewportEl!: HTMLElement;
  @query('.import-input') private importInput!: HTMLInputElement;

  @state() private building!: BuildingConfig;
  @state() private display!: DisplayConfig;
  @state() private machines: MachineDef[] = [];
  /** Remembered machine filter (shared with the overview); machines left out are hidden. */
  @state() private filter: FleetFilter = loadFleetFilter();
  /** Remembered state filter (state keys); machines in another state are hidden. */
  @state() private stateFilter: string[] = loadStateFilter();
  /** The viewer's own display toggles (their user settings), over the atelier's outside edit mode. */
  @state() private userDisplay: AtelierDisplayPrefs = {};
  @state() private mappings: StateMapping[] = [];
  @state() private thresholds: TrsThresholds[] = [];
  @state() private markers: PlacementMarker[] = [];
  /** The plant's machines an integration offers to add (MachineFleet3D_Catalog). */
  /** « Add a symbol › From the site »: the site's machines (#381), read when the wizard opens. */
  @state() private siteSymbols: SiteSymbols = { state: 'none' };
  /** Lines shown through a segment or a table (#373): the line's own value, by machine and line (`<id>#<index>`). */
  private lineSources = new Map<string, unknown>();
  /** The tables those lines are translated through, by datapoint (normalized): one catalogue for every machine. */
  private lookupTables = new Map<string, unknown>();
  /**
   * The tables followed (winccoa-wui-pages#107): each one alone, shared with the other views of the page, out of the
   * lots — in a lot it travelled whole at each change of the lot.
   */
  private tableFollows: SharedFollowSet | null = null;
  @state() private thresholdsOpen = false;
  /** Right machine-list drawer — hidden by default; shown on demand, as the viewer last left it in this atelier. */
  @state() private panelOpen = false;
  /** The viewer's last camera of this atelier has been put back (once, on load). */
  private lastViewRestored = false;
  /** The viewer has moved the camera since the atelier opened: a late-loaded last camera no longer applies. */
  private cameraMovedByUser = false;
  /** Pending save of the viewer's camera, once it has settled. */
  private viewSaveTimer = 0;
  @state() private selectedId: string | null = null;
  /** Machine whose built-in dashboard overlay is open (null = closed). */
  @state() private dashboardMachineId: string | null = null;
  /** Scene camera mode: 3D (perspective) or 2D (orthographic plan). */
  @state() private cameraMode: '2d' | '3d' = '3d';
  @state() private editing: MachineDef | null = null;
  /** The "add a symbol" wizard (#67), and the other ateliers' symbols it offers. */
  @state() private wizardOpen = false;
  @state() private otherSymbols: OtherSymbol[] = [];
  @state() private buildingOpen = false;
  /** The atelier's opening view dialog (#70). */
  @state() private openingOpen = false;
  /** Frame the opening view again on a resize while the camera is untouched (#72). */
  private readonly reframe = new OpeningReframe();
  private reframeFrame = 0;
  @state() private mappingOpen = false;
  @state() private atelierName = '';
  @state() private renaming = false;
  @state() private confirmDeleteOpen = false;
  @state() private viewpoints: Viewpoint[] = [];
  @state() private defaultViewpointId = '';
  /** The user's own viewpoints of this atelier and their default (their user settings, #60). */
  @state() private myViews: UserAtelierViews = { viewpoints: [] };
  /** The user's own default page is this atelier. */
  @state() private myLanding = false;
  @state() private viewpointsOpen = false;
  @state() private renamingVpId: string | null = null;
  /** The markers button (#379): placement markers shown — dragged, renamed, deleted, placed — or hidden. */
  @state() private markersShown = false;
  /** The pin being renamed / deleted, and where its editor opens (viewport px). */
  @state() private pinEdit: { id: string; x: number; y: number; label: string } | null = null;
  @state() private vpRenameValue = '';
  @state() private glbResources: GlbResource[] = [];
  @state() private billboardResources: GlbResource[] = [];
  @state() private resourcesOpen = false;
  @state() private editMode = false;
  @state() private dashboards: DashboardOption[] = [];
  /** The stop-cause catalogues (#74): each machine names its own, else the default one. */
  @state() private stopCatalogs: StopCauseCatalog[] = [];
  /** Assets from the Asset Lifecycle Intelligence module (machine link + obsolescence). */
  @state() private aliAssets: AliAssetInfo[] = [];

  private scene: SceneController | null = null;
  private readonly aliReader = new AliAssetReader();
  private resizeObserver: ResizeObserver | null = null;
  private visibility: IntersectionObserver | null = null;
  private readonly api = this.resolveApi();
  /**
   * The live datapoints (winccoa-wui-pages#109): the references in a group of their own, then one group per machine —
   * a change sends its machine's values only, and a machine redone leaves the others' subscriptions as they are.
   */
  private liveFollow: GroupedFollow | null = null;
  /** Last value received of each datapoint followed (normalized): given again to the targets when they are rebuilt. */
  private lastValues = new Map<string, unknown>();
  /** Datapoints refused alone (missing, not readable), normalized: a machine with no other input shows no data. */
  private missingDps = new Set<string>();
  /** The live data is paused: nobody looks at the view (winccoa-wui-pages#109). */
  private livePaused = false;
  private pauseTimer = 0;
  /** The page's tab is hidden; the view is on screen (its viewport intersects). */
  private tabHidden = false;
  private onScreen = true;
  /** Until the references answer: then a reference still unknown is taken as naming nothing. */
  private refsWaitTimer = 0;
  /** This view's saves sent and not seen written yet (time sent): their writes are not someone else's (#402). */
  private ownWrites: number[] = [];
  /** The viewer's settings (filters, bubbles, display toggles), read again on every login. */
  private settingsSub: Subscription | null = null;
  // One DP can drive several targets (e.g. the same DP bound to the state AND a
  // KPI of the same machine), so each key maps to a LIST of targets.
  private dpTargets = new Map<string, DpTarget[]>();
  /**
   * Value of each reference of the symbols (normalized DPE → datapoint it names, winccoa-fra-msp-stma#376): their
   * bindings are subscribed as the references name them now, and anew when one changes.
   */
  private refValues = new Map<string, string>();
  private resubscribeTimer = 0;
  /** A re-render for live values is due (LIVE_RENDER_MS). */
  private liveRenderTimer = 0;
  /** Values received for each machine's state (winccoa-fra-msp-stma#339): its inputs by key, its cause sources by rank. */
  private liveInputs = new Map<string, Record<string, unknown>>();
  private liveCauses = new Map<string, unknown[]>();
  private saveTimer = 0;
  private loaded = false;
  /** The canvas's WebGL context was released (forceContextLoss): a new scene needs a new canvas. */
  private contextReleased = false;
  /** The scene was built once (by `updated`); later ones come from a reconnect. */
  private sceneBuilt = false;
  /** This view's edit lock of the atelier (#402); null in a display-only view or without a backend. */
  private editLock: AtelierEditLock | null = null;
  /** Someone else edits the atelier (#402): edit mode and markers are theirs. */
  @state() private lockHolder: LockHolder | null = null;
  /** The revision of the atelier this view shows and saves on (#402). */
  private baseRevision = 0;
  /** The atelier saved by someone else since this view opened it (#402): said, and nothing saved over it. */
  @state() private remoteSave: { by: string; at: string } | null = null;
  /** A passing word on editing together (#402): lock refused or lost, change not saved. */
  @state() private collabNotice = '';
  private atelierSub: Subscription | null = null;
  /** Watches the shell's theme switch (applySkyTheme). */
  private themeObserver: MutationObserver | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    // Connected again after a disconnect (moved in the DOM): rebuild what disconnect released.
    if (this.sceneBuilt && !this.scene) this.setupScene();
    this.settingsSub = settingsCache.watch(['fleet-filter', 'fleet-ateliers', 'fleet-views'], () => this.restoreSettings());
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.settingsSub?.unsubscribe();
    this.settingsSub = null;
    this.releaseScene();
  }

  /** The viewer's settings, once loaded (and after a login). */
  private restoreSettings(): void {
    this.filter = loadFleetFilter();
    this.stateFilter = loadStateFilter();
    if (!this.atelier) return;
    this.userDisplay = loadDisplayPrefs(this.atelier.id);
    this.myViews = loadUserViews(this.atelier.id);
    this.myLanding = loadDefaultPage() === this.atelier.id;
    if (this.displayOnly) return;
    const view = loadViewPrefs(this.atelier.id);
    if (view.panel !== undefined) this.panelOpen = view.panel;
    // Their own bubbles (#400), loaded after the scene opened.
    this.scene?.setPersonalBubbles(loadPersonalBubbles(this.atelier.id), true);
    // Loaded after the scene opened: their last camera, unless they have moved it since.
    if (!this.cameraMovedByUser) this.restoreLastView();
  }

  override render(): TemplateResult {
    if (!this.building || !this.display) return html``;
    return html`
      <div class="page">
        ${this.renderTopbar()}
        ${this.renderCollab()}
        ${this.renderFilters()}
        <div class="stage">
          <div class="viewport">
            <canvas></canvas>
            <div class="overlay-layer"></div>
            ${this.renderViewpoints()} ${this.renderPinEdit()} ${this.renderDetail()}
            ${this.hideNav ? nothing : html`${this.renderNav()} ${this.renderViewBar()}`}
          </div>
          ${this.renderPanel()}
        </div>
        ${this.renderDialogs()}
      </div>
    `;
  }

  protected override willUpdate(changed: PropertyValues): void {
    // Edit grant revoked live (role assignment / canPublish) → drop out of edit mode.
    if ((changed.has('canEdit') || changed.has('displayOnly')) && !this.editable && this.editMode) {
      this.toggleEditMode();
    }
    // The markers are edited where shown (#379): hidden with the edit grant.
    if ((changed.has('canEdit') || changed.has('displayOnly')) && !this.editable && this.markersShown) {
      this.toggleMarkers();
    }
    if (changed.has('atelier') && this.atelier && !this.loaded) {
      this.loaded = true;
      // Display only: the catalog is the host's, known before the first live value.
      if (this.displayOnly) this.stopCatalogs = this.stopCauseCatalogs ?? [];
      this.atelierName = this.atelier.name;
      this.building = structuredClone(this.atelier.building);
      this.display = structuredClone(this.atelier.display);
      this.machines = structuredClone(this.atelier.machines);
      this.mappings = structuredClone(this.atelier.mappings);
      this.thresholds = structuredClone(this.atelier.trsThresholds ?? DEFAULT_TRS_THRESHOLDS);
      this.markers = structuredClone(this.atelier.markers ?? []);
      this.viewpoints = structuredClone(this.atelier.viewpoints ?? []);
      this.defaultViewpointId = this.atelier.defaultViewpointId ?? '';
      this.myViews = loadUserViews(this.atelier.id);
      this.myLanding = loadDefaultPage() === this.atelier.id;
        this.userDisplay = loadDisplayPrefs(this.atelier.id);
      if (!this.displayOnly) this.panelOpen = loadViewPrefs(this.atelier.id).panel ?? this.panelOpen;
      this.baseRevision = this.atelier.revision ?? 0;
    }
  }

  protected override updated(changed: PropertyValues): void {
    // The first render that has the canvas (an atelier) builds the scene once.
    if (!this.scene && this.building && this.isConnected && !this.sceneBuilt) {
      this.sceneBuilt = true;
      this.setupScene();
      if (!this.displayOnly) {
        // Editing data: graphics library, WinCC OA dashboards, the catalogs through the store.
        void this.loadResources();
        void this.loadDashboards();
        void this.loadStopCauses();
      }
      void this.loadAliAssets();
    }
    if (changed.has('filter') || changed.has('stateFilter') || changed.has('machines')) {
      const out = this.filteredOutIds();
      this.scene?.setFilteredOut(out);
      // The card of a machine the filter leaves out closes with it.
      if (this.selectedId && out.has(this.selectedId)) this.selectedId = null;
    }
    if (changed.has('userDisplay')) this.applyDisplay();
    // The machine of the detail card is outlined in the scene (null: the card is closed).
    this.scene?.setSelected(this.selectedId);
  }

  /** Edit affordances: the combined grant, never in display-only mode. */
  private get editable(): boolean {
    return this.canEdit && !this.displayOnly;
  }

  /** Public views and the welcome atelier for everyone: their own role (#278), never in display-only mode. */
  private get publicViewsWritable(): boolean {
    return this.canPublicViews && !this.displayOnly;
  }

  /** Create the WebGL scene, its observers and the live datapoint subscription. */
  /**
   * The sky and the fog of the scene in the iX theme's colours. WebGL cannot read a CSS variable: each
   * token is resolved by the browser on a probe element (its computed colour).
   */
  private applySkyTheme(): void {
    const scene = this.scene;
    if (!scene) return;
    const probe = document.createElement('span');
    probe.hidden = true;
    this.renderRoot.appendChild(probe);
    const read = (token: string): string => {
      probe.style.color = `var(${token})`;
      return getComputedStyle(probe).color;
    };
    scene.setSkyTheme({
      background: read('--theme-color-1'),
      surface: read('--theme-color-2'),
      info: read('--theme-color-info'),
      warm: read('--theme-color-warning'),
      text: read('--theme-color-std-text')
    });
    probe.remove();
  }

  private setupScene(): void {
    if (this.contextReleased) {
      // A released canvas keeps its lost WebGL context: draw on a fresh one.
      this.canvasEl.replaceWith(document.createElement('canvas'));
      this.contextReleased = false;
    }
    this.scene = new SceneController(
      this.canvasEl,
      this.overlayEl,
      this.viewportEl,
      (id) => this.onSelect(id)
    );
    const store = this.store;
    if (store) this.scene.setResourceResolver((ref) => store.readResourceDataUrl(ref));
    // The Blender building kit, when the web server serves it (else the procedural building).
    this.scene.setBuildingKit(BUILDING_KIT_BASE);
    this.scene.setOnMachineMove((id, x, z) => this.onMachineMove(id, x, z));
    this.scene.setOnMarkerMove((id, x, z) => this.onMarkerMove(id, x, z));
    this.scene.setOnMarkerPick((id, sx, sy) => this.openPinEdit(id, sx, sy));
    this.scene.setOnMarkerAdd((x, z) => this.addMarker(x, z));
    this.scene.setOnBubbleEdit((id, patch, personal) => this.onBubbleEdit(id, patch, personal));
    this.scene.setEditMode(this.editMode);
    this.scene.setMarkersVisible(this.markersShown);
    this.scene.setOnRotate(this.onCameraRotate);
    this.scene.setOnUserMove(() => this.onUserMove());
    this.scene.setBuilding(this.building);
    this.scene.setMarkers(this.markers);
    this.scene.setMachines(this.machines);
    // Outside edit mode, the viewer's own bubbles (#400): moved and resized by them, for them.
    this.scene.setPersonalBubbles(this.displayOnly ? {} : loadPersonalBubbles(this.atelier.id), !this.displayOnly);
    this.applyStateColors();
    this.applySkyTheme();
    this.themeObserver?.disconnect();
    // The shell switches the iX theme (light/dark) on <html> or <body>: the sky follows.
    this.themeObserver = new MutationObserver(() => this.applySkyTheme());
    for (const el of [document.documentElement, document.body]) this.themeObserver.observe(el, { attributes: true });
    this.applyDisplay();
    this.scene.resize();
    this.scene.start();
    this.applyDefaultViewpoint();
    this.resubscribeDps();
    this.startCollaboration();

    this.resizeObserver = new ResizeObserver(() => {
      this.scene?.resize();
      this.scheduleReframe();
    });
    this.resizeObserver.observe(this.viewportEl);
    this.visibility = new IntersectionObserver((entries) => {
      this.onScreen = entries.some((e) => e.isIntersecting);
      if (this.onScreen) this.scene?.start();
      else this.scene?.stop();
      this.watchAttention();
    });
    this.visibility.observe(this.viewportEl);
    this.tabHidden = document.hidden;
    document.addEventListener('visibilitychange', this.onTabVisibility);
  }

  /** Release everything setupScene created: timers, observers, live data, WebGL. */
  private releaseScene(): void {
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    if (this.viewSaveTimer) {
      clearTimeout(this.viewSaveTimer);
      this.viewSaveTimer = 0;
      this.saveLastView();
    }
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    clearTimeout(this.resubscribeTimer);
    this.resubscribeTimer = 0;
    clearTimeout(this.liveRenderTimer);
    this.liveRenderTimer = 0;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    cancelAnimationFrame(this.reframeFrame);
    this.reframeFrame = 0;
    this.visibility?.disconnect();
    this.visibility = null;
    this.stopLive();
    clearTimeout(this.pauseTimer);
    this.pauseTimer = 0;
    this.livePaused = false;
    document.removeEventListener('visibilitychange', this.onTabVisibility);
    this.dpTargets = new Map();
    this.lastValues = new Map();
    this.missingDps = new Set();
    this.lookupTables = new Map();
    this.stopCollaboration();
    if (this.scene) {
      this.scene.dispose();
      this.scene = null;
      this.contextReleased = true;
    }
  }

  /** Live counts beside the atelier's name, faults and stops first (#65); the filter bar applies. */
  private renderStats(): TemplateResult {
    const out = this.filteredOutIds();
    const shown = this.machines.filter((m) => !out.has(m.id));
    const stats = fleetStats(shown, atelierStates(this.mappings.length ? this.mappings : DEFAULT_STATE_MAPPINGS));
    const item = (cls: string, n: number, label: string): TemplateResult =>
      html`<span class="stat ${cls}" title=${label} aria-label=${`${label} : ${n}`}><span class="stat__dot"></span>${n}<span class="stat__label">${label}</span></span>`;
    return html`<div class="stats">
      ${item('stat--fault', stats.fault, localize(MSG.view.statFault))}
      ${item('stat--stop', stats.stop, localize(MSG.view.statStop))}
      ${item('stat--prod', stats.production, localize(MSG.view.statProduction))}
      ${stats.offline > 0 ? item('stat--offline', stats.offline, DISCONNECTED_LABEL) : ''}
    </div>`;
  }

  private renderTopbar(): TemplateResult | typeof nothing {
    if (this.hideToolbar) return nothing;
    if (this.displayOnly) {
      return html`
        <div class="topbar">
          <ix-typography class="title" format="h3">${this.atelierName || localize(MSG.view.atelier)}</ix-typography>
          ${this.renderStats()}
          <span class="topbar-spacer"></span>
          ${this.renderDisplayToolbar()}
        </div>
      `;
    }
    return html`
      <div class="topbar">
        <ix-icon-button ghost icon="arrow-left" title=${localize(MSG.view.backToAteliers)} @click=${this.back}></ix-icon-button>
        ${this.renaming
          ? html`<ix-input
                class="title-input"
                .value=${this.atelierName}
                @valueChange=${(e: CustomEvent<string>) => (this.atelierName = String(e.detail))}
                @keydown=${this.onRenameKey}
              ></ix-input>
              <ix-icon-button ghost icon="check" title=${localize(MSG.view.confirm)} @click=${this.commitRename}></ix-icon-button>`
          : html`<ix-typography class="title" format="h3">${this.atelierName || localize(MSG.view.atelier)}</ix-typography>
              ${this.editable
                ? html`<ix-icon-button ghost icon="pen" title=${localize(MSG.view.renameAtelier)} @click=${this.startRename}></ix-icon-button>`
                : ''}`}
        ${this.renderStats()}
        <span class="topbar-spacer"></span>
        ${this.renderToolbar()}
        ${this.editable
          ? html`<ix-icon-button ghost icon="trashcan" title=${localize(MSG.view.deleteAtelier)} @click=${() => (this.confirmDeleteOpen = true)}></ix-icon-button>`
          : ''}
        ${this.roleAi ? html`<mf-ai-prompt></mf-ai-prompt>` : ''}
      </div>
    `;
  }

  /** Display-only toolbar: what changes the view, never the atelier. */
  private renderDisplayToolbar(): TemplateResult {
    return html`
      <div class="toolbar">
        <ix-icon-button icon="undo" ghost title=${localize(MSG.view.resetView)} @click=${() => this.resetView()}></ix-icon-button>
        ${this.renderDisplayToggles()}
        <ix-icon-button icon="screenshot" ghost title=${localize(MSG.view.viewpoints)} variant=${this.viewpointsOpen ? 'primary' : 'secondary'} @click=${() => (this.viewpointsOpen = !this.viewpointsOpen)}></ix-icon-button>
        <ix-icon-button icon="app-menu" ghost title=${localize(MSG.view.machines)} variant=${this.panelOpen ? 'primary' : 'secondary'} @click=${() => this.togglePanel()}></ix-icon-button>
        ${this.renderFullscreenButton()}
      </div>
    `;
  }

  /** Roof / labels / alerts-only toggles (saved with the atelier, except in display-only mode). */
  private renderDisplayToggles(): TemplateResult {
    return html`
      <ix-icon-button icon="home" ghost title=${localize(MSG.view.roof)} variant=${this.shownDisplay.roof ? 'primary' : 'secondary'} @click=${() => this.toggleDisplay('roof')}></ix-icon-button>
      <ix-icon-button icon="label" ghost title=${localize(MSG.view.labels)} variant=${this.shownDisplay.labels ? 'primary' : 'secondary'} @click=${() => this.toggleDisplay('labels')}></ix-icon-button>
      <ix-icon-button icon="warning" ghost title=${localize(MSG.view.alertsOnly)} variant=${this.shownDisplay.alertOnly ? 'primary' : 'secondary'} @click=${() => this.toggleDisplay('alertOnly')}></ix-icon-button>
    `;
  }

  private renderFullscreenButton(): TemplateResult | typeof nothing {
    if (!this.fullscreenButton) return nothing;
    const title = this.fullscreenActive ? MSG.view.exitFullscreen : MSG.view.fullscreen;
    return html`<ix-icon-button
      class="fullscreen-btn"
      icon=${this.fullscreenActive ? 'minimize' : 'maximize'}
      ghost
      title=${localize(title)}
      @click=${() => this.dispatchEvent(new CustomEvent('wui:fullscreen'))}
    ></ix-icon-button>`;
  }

  private renderToolbar(): TemplateResult {
    return html`
      <div class="toolbar">
        <ix-icon-button icon="undo" ghost title=${localize(MSG.view.resetView)} @click=${() => this.resetView()}></ix-icon-button>
        ${this.editable
          ? html`<ix-icon-button icon="move" ghost ?disabled=${this.lockHolder !== null && !this.editMode} title=${this.lockHolder ? lockHolderMsg(this.lockHolder.user, this.lockHolder.since) : localize(MSG.view.editMode)} variant=${this.editMode ? 'primary' : 'secondary'} @click=${this.toggleEditMode}></ix-icon-button>
              <ix-icon-button icon="eye" ghost title=${localize(MSG.bubble.hoverMode)} variant=${this.display.bubblesOnHover ? 'primary' : 'secondary'} @click=${this.toggleBubblesOnHover}></ix-icon-button>
              <ix-icon-button icon="location" ghost ?disabled=${this.lockHolder !== null && !this.markersShown} title=${this.lockHolder ? lockHolderMsg(this.lockHolder.user, this.lockHolder.since) : localize(MSG.markers.toggle)} variant=${this.markersShown ? 'primary' : 'secondary'} @click=${this.toggleMarkers}></ix-icon-button>`
          : ''}
        ${this.renderDisplayToggles()}
        <ix-icon-button icon="screenshot" ghost title=${localize(MSG.view.viewpoints)} variant=${this.viewpointsOpen ? 'primary' : 'secondary'} @click=${() => (this.viewpointsOpen = !this.viewpointsOpen)}></ix-icon-button>
        <ix-icon-button icon="box-open" ghost title=${localize(MSG.view.graphicsCatalogGlb)} @click=${() => (this.resourcesOpen = true)}></ix-icon-button>
        <ix-icon-button icon="building1" ghost title=${localize(MSG.view.configureBuilding)} @click=${() => (this.buildingOpen = true)}></ix-icon-button>
        <ix-icon-button icon="home" ghost title=${localize(MSG.opening.atelierButton)} @click=${() => (this.openingOpen = true)}></ix-icon-button>
        <ix-icon-button icon="configuration" ghost title=${localize(MSG.view.stateMappings)} @click=${() => (this.mappingOpen = true)}></ix-icon-button>
        ${this.editable
          ? html`<ix-icon-button icon="download" ghost title=${localize(MSG.view.importAtelier)} @click=${this.triggerImport}></ix-icon-button>`
          : ''}
        <ix-icon-button icon="upload" ghost title=${localize(MSG.view.exportAtelier)} @click=${this.exportAtelier}></ix-icon-button>
        <ix-icon-button icon="app-menu" ghost title=${localize(MSG.view.machines)} variant=${this.panelOpen ? 'primary' : 'secondary'} @click=${() => this.togglePanel()}></ix-icon-button>
        ${this.renderFullscreenButton()}
      </div>
      <input
        type="file"
        accept="application/json,.json"
        class="import-input"
        @change=${this.onImportFile}
      />
    `;
  }

  // eslint-disable-next-line max-lines-per-function -- compact navigation pad markup
  private renderNav(): TemplateResult {
    const corner = this.building.navCorner ?? DEFAULT_NAV_CORNER;
    return html`
      <div class="nav nav--${corner}">
        <div class="nav-pad">
          <span></span>
          <ix-icon-button ghost icon="chevron-up" title=${localize(MSG.view.tiltUp)} @click=${() => this.scene?.orbitBy(0, -TILT_STEP)}></ix-icon-button>
          <span></span>
          <ix-icon-button ghost icon="chevron-left" title=${localize(MSG.view.rotateLeft)} @click=${() => this.scene?.orbitBy(-ORBIT_STEP, 0)}></ix-icon-button>
          <ix-icon-button ghost icon="home" title=${localize(MSG.view.defaultView)} @click=${() => this.goHomeByUser()}></ix-icon-button>
          <ix-icon-button ghost icon="chevron-right" title=${localize(MSG.view.rotateRight)} @click=${() => this.scene?.orbitBy(ORBIT_STEP, 0)}></ix-icon-button>
          <span></span>
          <ix-icon-button ghost icon="chevron-down" title=${localize(MSG.view.tiltDown)} @click=${() => this.scene?.orbitBy(0, TILT_STEP)}></ix-icon-button>
          <span></span>
        </div>
        <div class="nav-zoom">
          <ix-icon-button ghost icon="zoom-in" title=${localize(MSG.view.zoomIn)} @click=${() => this.scene?.zoomBy(ZOOM_IN)}></ix-icon-button>
          <ix-icon-button ghost icon="zoom-out" title=${localize(MSG.view.zoomOut)} @click=${() => this.scene?.zoomBy(ZOOM_OUT)}></ix-icon-button>
        </div>
        <div class="nav-views">
          <ix-button outline @click=${() => this.applyPreset('top')}>${localizeDir(MSG.view.presetTop)}</ix-button>
          <ix-button outline @click=${() => this.applyPreset('front')}>${localizeDir(MSG.view.presetFront)}</ix-button>
          <ix-button outline @click=${() => this.applyPreset('side')}>${localizeDir(MSG.view.presetSide)}</ix-button>
          <ix-button outline @click=${() => this.applyPreset('iso')}>${localizeDir(MSG.view.presetIso)}</ix-button>
        </div>
        <div class="mode-toggle" role="group" title=${localize(MSG.view.cameraModeToggle)}>
          <button
            type="button"
            class="mode-btn ${this.cameraMode === '3d' ? 'mode-btn--on' : ''}"
            @click=${() => this.setCameraMode('3d')}
          >3D</button>
          <button
            type="button"
            class="mode-btn ${this.cameraMode === '2d' ? 'mode-btn--on' : ''}"
            @click=${() => this.setCameraMode('2d')}
          >2D</button>
        </div>
      </div>
    `;
  }

  /** Flip the active camera type without changing the viewpoint. */
  private switchCamera(mode: '2d' | '3d'): void {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.scene?.setCameraMode(mode);
  }

  /** 2D/3D toggle button: 2D ⇒ plan (top) view; 3D ⇒ default viewpoint / home. */
  private setCameraMode(mode: '2d' | '3d'): void {
    this.switchCamera(mode);
    if (mode === '2d') {
      // The plan straight down, also out of a 2D locked at a tilt (opening view C, #70).
      this.scene?.setCameraMode('2d');
      this.scene?.setView('top');
    } else this.goHome(true);
    this.scheduleViewSave();
  }

  /** User rotated the camera — only possible in 3D (in 2D rotate inputs pan, #57). */
  private readonly onCameraRotate = (): void => {
    if (this.cameraMode === '2d') this.switchCamera('3d');
  };

  /** Camera-preset button: changing to a non-top angle leaves 2D for 3D first. */
  private applyPreset(preset: 'top' | 'front' | 'side' | 'iso'): void {
    if (this.cameraMode === '2d' && preset !== 'top') this.switchCamera('3d');
    this.scene?.setView(preset);
  }

  /** The filter bar over this atelier's machines (filter pruned to what still exists), plus their state. */
  private renderFilters(): TemplateResult {
    const dims = filterDimensions(this.machines);
    const states = this.stateValues();
    if (dims.length === 0 && states.length === 0) return html``;
    const stateDim = localize(MSG.view.filterState);
    const filter: FleetFilter = { ...pruneFilter(this.filter, dims) };
    const stateSelected = states.filter((s) => s.keys.some((k) => this.stateFilter.includes(k))).map((s) => s.label);
    if (stateSelected.length > 0) filter[stateDim] = stateSelected;
    return html`<mf-filter-bar
      class="filters"
      .dimensions=${[...dims, { key: stateDim, values: states.map((s) => s.label) }]}
      .filter=${filter}
      .shown=${this.machines.length - this.filteredOutIds().size}
      .total=${this.machines.length}
      @wui:filter=${(e: CustomEvent<FleetFilter>) => this.onFilter(e.detail, stateDim)}
    ></mf-filter-bar>`;
  }

  private onFilter(filter: FleetFilter, stateDim: string): void {
    const { [stateDim]: stateLabels = [], ...tags } = filter;
    this.filter = tags;
    saveFleetFilter(tags);
    this.stateFilter = this.stateValues()
      .filter((s) => stateLabels.includes(s.label))
      .flatMap((s) => s.keys);
    saveStateFilter(this.stateFilter);
  }

  /**
   * The states the machines of this atelier can take (their mappings'), one per label: two mappings
   * may name a state alike under different keys (« Production » of the built-in states and of a
   * mapping with its own), and the filter shows it once for all of them.
   */
  private stateValues(): { label: string; keys: string[] }[] {
    const out: { label: string; keys: string[] }[] = [];
    for (const m of this.machines) {
      for (const s of mappingStates(this.mappingFor(m))) {
        const same = out.find((o) => o.label === s.label);
        if (!same) out.push({ label: s.label, keys: [s.key] });
        else if (!same.keys.includes(s.key)) same.keys.push(s.key);
      }
    }
    return out;
  }

  /** Ids of the machines the filter leaves out (tags, then state). */
  private filteredOutIds(): Set<string> {
    const filter = pruneFilter(this.filter, filterDimensions(this.machines));
    const byState = this.stateFilter.length > 0;
    if (!isFilterActive(filter) && !byState) return new Set();
    return new Set(
      this.machines
        .filter((m) => !matchesFilter(m, filter) || (byState && !this.stateFilter.includes(m.state)))
        .map((m) => m.id)
    );
  }

  /** Always-on bottom bar of ghost buttons to jump between saved camera views. */

  private renderViewBar(): TemplateResult {
    if (this.viewpoints.length === 0) return html``;
    return html`
      <div class="viewbar">
        <ix-icon class="viewbar-icon" name="eye"></ix-icon>
        ${this.viewpoints.map(
          (vp) => html`<ix-button
            class="viewbar-btn"
            ghost
            @click=${() => this.applyViewpoint(vp)}
          >${vp.name}</ix-button>`
        )}
      </div>
    `;
  }

  /** Public viewpoints (the atelier's, role `edit`) and the user's own (#60), with the default pages. */
  private renderViewpoints(): TemplateResult {
    if (!this.viewpointsOpen) return html``;
    return html`
      <div class="viewpoints">
        ${this.renderVpGroup('public')} ${this.displayOnly ? '' : this.renderVpGroup('mine')}
        ${this.displayOnly
          ? ''
          : html`<div class="vp-pages">
              <label>
                <input type="checkbox" .checked=${this.myLanding} @change=${(e: Event) => this.setMyLanding((e.target as HTMLInputElement).checked)} />
                ${localizeDir(MSG.view.myLanding)}
              </label>
              ${this.publicViewsWritable
                ? html`<label>
                    <input type="checkbox" .checked=${this.atelier.landing === true} @change=${(e: Event) => this.setPublicLanding((e.target as HTMLInputElement).checked)} />
                    ${localizeDir(MSG.view.publicLanding)}
                  </label>`
                : ''}
            </div>`}
      </div>
    `;
  }

  private renderVpGroup(scope: VpScope): TemplateResult {
    const list = this.vpList(scope);
    const canWrite = scope === 'mine' || this.publicViewsWritable;
    return html`
      <div class="vp-head">
        <span>${localizeDir(scope === 'public' ? MSG.view.publicViews : MSG.view.myViews)}</span>
        ${canWrite
          ? html`<ix-button variant="secondary" @click=${() => this.saveViewpoint(scope)}>
              <ix-icon name="plus" slot="icon"></ix-icon>${localizeDir(MSG.view.saveView)}
            </ix-button>`
          : ''}
      </div>
      ${list.length === 0
        ? html`<div class="muted">${localizeDir(MSG.view.noViewpoints)}</div>`
        : html`<div class="vp-list">${list.map((vp) => this.renderViewpointRow(vp, scope))}</div>`}
    `;
  }

  private renderViewpointRow(vp: Viewpoint, scope: VpScope): TemplateResult {
    const canWrite = scope === 'mine' || this.publicViewsWritable;
    if (this.renamingVpId === vp.id) {
      return html`<div class="vp-row">
        <ix-input
          class="vp-input"
          .value=${this.vpRenameValue}
          @valueChange=${(e: CustomEvent<string>) => (this.vpRenameValue = String(e.detail))}
          @keydown=${(e: KeyboardEvent) => this.onVpRenameKey(e, vp, scope)}
        ></ix-input>
        <ix-icon-button ghost size="16" icon="check" title=${localize(MSG.view.confirm)} @click=${() => this.commitVpRename(vp, scope)}></ix-icon-button>
      </div>`;
    }
    const isDefault = vp.id === this.vpDefaultId(scope);
    return html`<div class="vp-row">
      <span class="vp-name" title=${localize(MSG.view.goToView)} @click=${() => this.applyViewpoint(vp)}>
        ${vp.name}${vp.mode === '2d' ? ' (2D)' : ''}${isDefault ? html`<ix-icon class="vp-default-badge" name="star-filled" size="12"></ix-icon>` : ''}
      </span>
      ${canWrite
        ? html`<ix-icon-button
              ghost
              size="16"
              icon=${isDefault ? 'star-filled' : 'star'}
              variant=${isDefault ? 'primary' : 'secondary'}
              title=${isDefault
                ? localize(MSG.view.defaultViewpointOn)
                : localize(MSG.view.defaultViewpointOff)}
              @click=${() => this.setDefaultViewpoint(vp.id, scope)}
            ></ix-icon-button>
            <ix-icon-button ghost size="16" icon="refresh" title=${localize(MSG.view.refreshFromCamera)} @click=${() => this.updateViewpoint(vp.id, scope)}></ix-icon-button>
            <ix-icon-button ghost size="16" icon="pen" title=${localize(MSG.view.rename)} @click=${() => this.startVpRename(vp)}></ix-icon-button>
            <ix-icon-button ghost size="16" icon="trashcan" title=${localize(MSG.view.delete)} @click=${() => this.deleteViewpoint(vp.id, scope)}></ix-icon-button>`
        : ''}
    </div>`;
  }

  private renderPanel(): TemplateResult {
    if (!this.panelOpen) return html``;
    return html`
      <div class="drawer">
        <mf-config-panel
          .machines=${this.machines}
          .states=${atelierStates(this.mappings.length ? this.mappings : DEFAULT_STATE_MAPPINGS)}
          .canEdit=${this.editable}
          ?list-only=${this.displayOnly}
          @wui:focus=${(e: CustomEvent<{ id: string }>) => this.onFocus(e.detail.id)}
          @wui:edit=${(e: CustomEvent<{ id: string }>) => this.onEdit(e.detail.id)}
          @wui:delete=${(e: CustomEvent<{ id: string }>) => this.onDelete(e.detail.id)}
          @wui:show=${(e: CustomEvent<{ id: string }>) => this.onShowMachine(e.detail.id)}
          @wui:add=${() => this.openWizard()}
        ></mf-config-panel>
      </div>
    `;
  }

  private renderDetail(): TemplateResult {
    if (!this.selectedId) return html``;
    const m = this.scene?.getMachine(this.selectedId);
    if (!m) return html``;
    const offline = isDisconnected(m);
    const mapping = this.mappingFor(m);
    const headColor = stateColor(mapping, offline ? 'disconnected' : m.state);
    return html`
      <div class="detail">
        <div class="detail__head">
          <span class="dot" style="background:${headColor}"></span>
          <ix-typography class="name" format="h3" title=${m.name}>${m.name}</ix-typography>
          <ix-chip outline>${m.loc ?? machineTypeLabel(m.type)}</ix-chip>
          ${this.displayOnly
            ? nothing
            : html`<ix-icon-button ghost icon=${this.editable ? 'pen' : 'eye'} title=${this.editable ? localize(MSG.view.edit) : localize(MSG.view.viewOnly)} @click=${() => this.onEdit(m.id)}></ix-icon-button>`}
          <ix-icon-button ghost icon="close" title=${localize(MSG.view.close)} @click=${() => (this.selectedId = null)}></ix-icon-button>
        </div>
        ${offline
          ? html`<div class="detail__offline" style="--c:${stateColor(mapping, 'disconnected')}">${DISCONNECTED_LABEL}</div>`
          : this.renderInfoRows(m)}
        ${this.displayOnly ? nothing : this.renderDashboardLink(m)}
      </div>
    `;
  }

  private renderDashboardLink(m: Machine): TemplateResult {
    // Always offer a dashboard: the built-in contextualised one, or — when the
    // machine is configured for it — a specific WinCC OA dashboard. Plus any
    // custom URL links (each opens in a new tab).
    // A machine whose links stay within the application shows only those (appLinksOnly).
    const links = (m.dashboardLinks ?? [])
      .filter((l) => l.url.trim() !== '' && (!m.appLinksOnly || appLinkHref(l.url) !== undefined))
      .slice(0, MAX_DASHBOARD_LINKS);
    return html`
      <ix-button class="dash-btn" variant="primary" @click=${() => this.openMachineDashboard(m)}>
        <ix-icon name="ontology" slot="icon"></ix-icon>${localizeDir(MSG.view.openDashboard)}
      </ix-button>
      ${links.map(
        (l) => html`<ix-button
          class="dash-btn"
          variant="secondary"
          icon=${l.icon || 'ontology'}
          title=${l.url}
          @click=${() => this.openLink(l.url, m.appLinksOnly === true)}
        >${l.label || localize(MSG.view.link)}</ix-button>`
      )}
    `;
  }

  /**
   * Open a configured dashboard-link URL in a new browser tab — or, for a link that stays
   * within the application (`inApp`), in the application itself.
   */
  private openLink(raw: string, inApp = false): void {
    if (inApp) {
      const href = appLinkHref(raw);
      if (href) window.location.assign(href);
      return;
    }
    const url = raw.trim();
    if (!url) return;
    // Accept full URLs and site-relative paths; otherwise assume https.
    const href = /^(https?:\/\/|\/)/i.test(url) ? url : `https://${url}`;
    window.open(href, '_blank', 'noopener,noreferrer');
  }

  /** Popup info rows — ordered & filtered by the per-machine "Affichage" config. */
  private renderInfoRows(m: Machine): TemplateResult {
    const rows = shownSlots(m)
      .filter((s) => s.inPopup)
      .map((s) => this.popupRow(s, m))
      .filter((r): r is TemplateResult => r !== null);
    if (rows.length === 0) return html`<div class="muted">${localizeDir(MSG.view.noInformation)}</div>`;
    return html`<div class="detail__info">${rows}</div>`;
  }

  private popupRow(slot: DisplaySlot, m: Machine): TemplateResult | null {
    const cell = this.popupCell(slot, m);
    if (!cell) return null;
    return html`
      <div class="kpi">
        <span class="kpi__label">${cell.label}</span>
        <span class="kpi__value" style=${cell.style ?? ''}>${cell.value}</span>
      </div>
    `;
  }

  private popupCell(
    slot: DisplaySlot,
    m: Machine
  ): { label: string; value: string | number; style?: string } | null {
    if (slot.kind === 'state') {
      return {
        label: localize(MSG.view.state),
        value: stateLabel(this.mappingFor(m), m.state),
        style: `color:${stateColor(this.mappingFor(m), m.state)};font-weight:700`
      };
    }
    if (slot.kind === 'stopCause') {
      const cause = isRunningState(this.mappingFor(m), m.state) ? undefined : (m.stopCauseLabel || m.stopCause);
      return cause != null && cause !== '' ? { label: localize(MSG.view.stopCause), value: cause } : null;
    }
    if (slot.kind === 'workOrder') {
      return m.workOrder != null && m.workOrder !== ''
        ? { label: localize(MSG.view.workOrder), value: m.workOrder }
        : null;
    }
    if (slot.kind === 'operation') {
      return m.operation != null && m.operation !== ''
        ? { label: localize(MSG.view.operation), value: m.operation }
        : null;
    }
    if (slot.kind === 'alarmCode') {
      // Shown while the machine is not producing (stop, maintenance…), as the stop cause.
      const code = isRunningState(this.mappingFor(m), m.state) ? undefined : m.alarmCode;
      return code != null && code !== '' ? { label: localize(MSG.view.alarmCode), value: code } : null;
    }
    if (slot.kind === 'param') {
      const p = slot.param;
      if (!p) return null;
      const value = p.value == null ? '—' : `${formatParamValue(p.value, p.decimals)}${p.unit ? ` ${p.unit}` : ''}`;
      return { label: p.label || slot.label, value };
    }
    if (slot.kind === 'obsolescence') {
      if (m.aliRiskScore == null) return null;
      const level = m.aliRiskLabel ? ` — ${m.aliRiskLabel}` : '';
      return {
        label: localize(MSG.view.obsolescenceAli),
        value: `${m.aliRiskScore}${level}`,
        style: m.aliRiskColor ? `color:${m.aliRiskColor};font-weight:700` : ''
      };
    }
    // kind === 'kpi'
    const k = slot.kpi;
    if (!k) return null;
    const v = (m.kpiCalcValues ?? {})[k.id];
    const info = KPI_TYPE_INFO[k.type];
    const value = v == null ? '—' : `${formatParamValue(v)} ${info.unit}`;
    const color = (m.kpiCalcColors ?? {})[k.id];
    return { label: slot.label, value, style: color ? `color:${color};font-weight:700` : '' };
  }

  private renderDialogs(): TemplateResult {
    return html`
      ${this.buildingOpen
        ? html`<mf-building-dialog
            .building=${this.building}
            .canEdit=${this.editable}
            @wui:apply=${(e: CustomEvent<{ building: BuildingConfig }>) => this.onBuilding(e.detail.building)}
            @wui:close=${() => (this.buildingOpen = false)}
          ></mf-building-dialog>`
        : ''}
      ${this.openingOpen
        ? html`<mf-opening-dialog
            .opening=${this.atelier.opening ?? {}}
            .moduleView=${this.moduleSettings.openingView}
            .preview=${{ name: this.atelierName || this.atelier.name, length: this.building.length, width: this.building.width, symbols: this.scene?.previewSymbols() ?? [] }}
            .canEdit=${this.editable}
            @wui:apply=${(e: CustomEvent<{ opening: AtelierOpening }>) => this.onOpening(e.detail.opening)}
            @wui:close=${() => (this.openingOpen = false)}
          ></mf-opening-dialog>`
        : ''}
      ${this.wizardOpen
        ? html`<mf-symbol-wizard
            .site=${this.siteSymbols}
            .others=${this.otherSymbols}
            .existing=${this.machines}
            .glbResources=${this.glbResources}
            .billboardResources=${this.billboardResources}
            .store=${this.store}
            @wui:resources=${() => (this.resourcesOpen = true)}
            @wui:addsymbol=${(e: CustomEvent<{ def: MachineDef; keepId: boolean }>) => this.onAddSymbol(e.detail.def, e.detail.keepId)}
            @wui:importsymbols=${(e: CustomEvent<SymbolImport>) => this.onImportSymbols(e.detail)}
            @wui:resourceadded=${() => void this.loadResources()}
            @wui:close=${() => (this.wizardOpen = false)}
          ></mf-symbol-wizard>`
        : ''}
      ${this.editing
        ? html`<mf-machine-dialog
            .machine=${this.editing}
            .siblings=${this.machines}
            .markers=${this.markers}
            .store=${this.store}
            .mappings=${this.mappings}
            .thresholds=${this.thresholds}
            .glbResources=${this.glbResources}
            .billboardResources=${this.billboardResources}
            .dashboards=${this.dashboards}
            .aliAssets=${this.aliAssets}
            .canEdit=${this.editable}
            .api=${this.api}
            @wui:apply=${(e: CustomEvent<{ machine: MachineDef }>) => this.onMachineApply(e.detail.machine)}
            @wui:mapping=${() => (this.mappingOpen = true)}
            @wui:thresholds=${() => (this.thresholdsOpen = true)}
            @wui:resources=${() => (this.resourcesOpen = true)}
            @wui:dashboardcreate=${(e: CustomEvent<{ machine: MachineDef }>) => this.onDashboardCreate(e.detail.machine)}
            @wui:dashboardexport=${(e: CustomEvent<{ machine: MachineDef }>) => this.onDashboardExport(e.detail.machine)}
            @wui:close=${() => (this.editing = null)}
          ></mf-machine-dialog>`
        : ''}
      ${this.mappingOpen
        ? html`<mf-state-mapping-dialog
            .mappings=${this.mappings}
            .canEdit=${this.editable}
            @wui:apply=${(e: CustomEvent<{ mappings: StateMapping[] }>) => this.onMappings(e.detail.mappings)}
            @wui:close=${() => (this.mappingOpen = false)}
          ></mf-state-mapping-dialog>`
        : ''}
      ${this.thresholdsOpen
        ? html`<mf-trs-thresholds-dialog
            .thresholds=${this.thresholds}
            .canEdit=${this.editable}
            @wui:apply=${(e: CustomEvent<{ thresholds: TrsThresholds[] }>) => this.onThresholds(e.detail.thresholds)}
            @wui:close=${() => (this.thresholdsOpen = false)}
          ></mf-trs-thresholds-dialog>`
        : ''}
      ${this.confirmDeleteOpen
        ? html`<mf-reason-dialog
            heading=${localize(MSG.view.confirmDeleteHeading)}
            message=${confirmDeleteAtelierMsg(this.atelierName)}
            @wui:confirm=${(e: CustomEvent<{ reason: string }>) => this.confirmDelete(e.detail.reason)}
            @wui:cancel=${() => (this.confirmDeleteOpen = false)}
          ></mf-reason-dialog>`
        : ''}
      ${this.resourcesOpen
        ? html`<mf-graphics-catalog
            .store=${this.store}
            .canEdit=${this.editable}
            @wui:change=${() => this.loadResources()}
            @wui:close=${() => (this.resourcesOpen = false)}
          ></mf-graphics-catalog>`
        : ''}
      ${this.renderMachineDashboard()}
    `;
  }

  /** Built-in contextualised machine dashboard overlay (mode 'default'). */
  private renderMachineDashboard(): TemplateResult {
    const symbol = this.dashboardMachineId ? this.scene?.getMachine(this.dashboardMachineId) : null;
    if (!symbol) return html``;
    // Its bindings as its references name them now (#376): the dashboard reads the workcenter the machine is in.
    const m = this.resolvedForView(symbol);
    return html`<mf-machine-dashboard
      .machine=${m}
      .mapping=${this.mappingFor(m)}
      .stopCauses=${this.causesOf(m)}
      .api=${this.api}
      .store=${this.store}
      atelierId=${this.atelier.id}
      atelierName=${this.atelierName}
      @wui:close=${() => (this.dashboardMachineId = null)}
    ></mf-machine-dashboard>`;
  }

  private async loadResources(): Promise<void> {
    if (!this.store) return;
    this.glbResources = await this.store.listResources('glb');
    this.billboardResources = await this.store.listResources('billboard');
  }

  /** The site's machines (#381) from the path the module settings declare; none declared: nothing asked. */
  private async loadSiteSymbols(): Promise<void> {
    const path = this.moduleSettings.siteSymbolsUrl;
    this.siteSymbols = path ? { state: 'loading' } : { state: 'none' };
    if (path) this.siteSymbols = await loadSiteSymbols(path, authHeaders());
  }

  /**
   * A machine's state and stop cause from the values received (fleet-core `liveState`): the state its mapping
   * gives once an input has a value (until then the state it has), the cause in progress from its sources by
   * priority, named from its catalogue.
   */
  private applyLiveState(machine: MachineDef): boolean {
    const causes = this.causesOf(machine);
    const live = liveState(this.mappingFor(machine), this.liveInputs.get(machine.id) ?? {}, this.liveCauses.get(machine.id) ?? [], causes);
    if (live.state !== null) machine.state = live.state;
    machine.stopCause = live.cause;
    machine.stopCauseLabel = formatStopCause(causes, live.cause);
    this.scene?.updateMachineLive(machine.id, { state: machine.state, stopCause: live.cause, stopCauseLabel: machine.stopCauseLabel });
    return true;
  }

  /** The causes of a machine's catalogue (#74): the one it names, else the default. */
  private causesOf(m: { stopCatalogId?: string }): StopCause[] {
    return causesFor(this.stopCatalogs, m.stopCatalogId);
  }

  private async loadStopCauses(): Promise<void> {
    if (!this.store) return;
    this.stopCatalogs = await this.store.listCatalogs();
    // Re-resolve the causes received, and the states a cause's class gives, against the fresh catalogues.
    let touched = false;
    for (const m of this.machines) {
      if (!this.liveInputs.has(m.id) && !this.liveCauses.has(m.id)) continue;
      if (this.applyLiveState(m)) touched = true;
    }
    if (touched) this.machines = [...this.machines];
  }

  /** Load the ALI asset inventory (read-only) and resolve linked machines' risk. */
  private async loadAliAssets(): Promise<void> {
    this.aliAssets = await this.aliReader.list();
    this.applyAliRisk();
  }

  /** Resolve each linked machine's composite ALI risk from the loaded inventory
   * and push it onto the scene (bubble / popup show it via the Affichage config). */
  private applyAliRisk(): void {
    const byId = new Map(this.aliAssets.map((a) => [a.id, a]));
    let touched = false;
    for (const m of this.machines) {
      const info = m.aliAssetId ? byId.get(m.aliAssetId) : undefined;
      const score = info?.risk.score;
      const label = info?.risk.label;
      const color = info?.risk.color;
      if (m.aliRiskScore === score && m.aliRiskLabel === label && m.aliRiskColor === color) continue;
      m.aliRiskScore = score;
      m.aliRiskLabel = label;
      m.aliRiskColor = color;
      this.scene?.updateMachineLive(m.id, { aliRiskScore: score, aliRiskLabel: label, aliRiskColor: color });
      touched = true;
    }
    if (touched) this.machines = [...this.machines];
  }

  private async loadDashboards(): Promise<void> {
    let service: DashboardService;
    try {
      service = container.resolve(DashboardService);
    } catch {
      return; // Service unavailable (e.g. offline preview) — manual entry only.
    }
    try {
      const list = await firstValueFrom(service.list());
      this.dashboards = list.map((d) => ({ id: d.id, name: dashboardLabel(d.settings.name, d.id) }));
    } catch {
      // Backend not connected — keep the empty list (dialog falls back to a number field).
    }
  }

  /** Open the machine's dashboard: a specific WinCC OA one (mode 'oa' + id) or
   * the built-in contextualised machine dashboard (overlay). */
  private openMachineDashboard(m: Machine): void {
    if (this.displayOnly) return;
    if (resolveDashboardMode(m) === 'oa' && m.dashboardId != null) {
      this.dispatchEvent(new RouterEvent(`/dashboard/${m.dashboardId}`));
      return;
    }
    this.dashboardMachineId = m.id;
  }

  /** Resolve the state mapping bound to a machine (for the dashboard Gantt). */
  private mappingFor(m: Pick<MachineDef, 'stateMappingId'>): StateMapping {
    return (
      this.mappings.find((mp) => mp.id === m.stateMappingId) ??
      this.mappings[0] ??
      DEFAULT_STATE_MAPPINGS[0]
    );
  }

  /** Atelier-wide mapping used for scene/label colours (the default, else first). */
  private primaryMapping(): StateMapping {
    return (
      this.mappings.find((mp) => mp.id === 'default') ??
      this.mappings[0] ??
      DEFAULT_STATE_MAPPINGS[0]
    );
  }

  /**
   * Push the atelier's states to the scene (dots, leaders, bubbles): those of every mapping
   * of the atelier — a machine may use another mapping than the primary one — with the
   * primary mapping's "not connected" overlay colour.
   */
  private applyStateColors(): void {
    const defs = atelierStates(this.mappings.length ? this.mappings : DEFAULT_STATE_MAPPINGS);
    const colors: Record<string, string> = Object.fromEntries(defs.map((s) => [s.key, s.color]));
    colors['disconnected'] = stateColor(this.primaryMapping(), 'disconnected');
    this.scene?.setStateColors(colors);
    this.scene?.setStateDefs(defs);
  }

  private resolveDashboardService(): DashboardService | null {
    try {
      return container.resolve(DashboardService);
    } catch {
      return null;
    }
  }

  private async onDashboardCreate(machine: MachineDef): Promise<void> {
    const service = this.resolveDashboardService();
    if (!service) return;
    try {
      const widgets = buildMachineWidgets(machine, this.atelier.id, this.atelierName || this.atelier.name);
      const settings = buildDashboardSettings(machine);
      const { id } = await firstValueFrom(service.create(settings, widgets, true));
      // Reflect the new association in the open dialog working copy.
      if (this.editing && this.editing.id === machine.id) {
        this.editing = { ...this.editing, dashboardId: id };
      }
      await this.loadDashboards();
    } catch {
      // Backend unavailable or no write rights — leave config unchanged.
    }
  }

  private async onDashboardExport(machine: MachineDef): Promise<void> {
    const service = this.resolveDashboardService();
    if (!service || machine.dashboardId == null) return;
    try {
      const dashboard = await firstValueFrom(service.get(machine.dashboardId));
      const kept = (dashboard.widgets ?? []).filter((w: { id: string }) => !isMachineWidget(w, machine.id));
      dashboard.widgets = [
        ...kept,
        ...buildMachineWidgets(machine, this.atelier.id, this.atelierName || this.atelier.name)
      ];
      await firstValueFrom(service.set(dashboard));
    } catch {
      // Backend unavailable or dashboard missing — nothing exported.
    }
  }

  // --- handlers --------------------------------------------------------------

  private onSelect(id: string): void {
    this.selectedId = id;
  }

  private onFocus(id: string): void {
    this.selectedId = id;
    this.scene?.focusMachine(id);
  }

  /** Edit mode moves the machines and their bubbles; the markers have their own button (#379). */
  private async toggleEditMode(): Promise<void> {
    if (!this.editMode && !(await this.takeLock())) return;
    this.editMode = !this.editMode;
    this.scene?.setEditMode(this.editMode);
    if (!this.editMode) void this.giveLockBackIfIdle();
  }

  /** Markers button (#379): shows the placement markers, a click on the floor adding one, or hides them. */
  private async toggleMarkers(): Promise<void> {
    if (!this.markersShown && !(await this.takeLock())) return;
    this.markersShown = !this.markersShown;
    this.scene?.setMarkersVisible(this.markersShown);
    if (!this.markersShown) {
      this.pinEdit = null;
      void this.giveLockBackIfIdle();
    }
  }

  // ------------------------------------------------------------------ several people on the atelier (#402)

  /**
   * Who edits the atelier and what others save (winccoa-fra-msp-stma#402): the edit lock watched, the atelier's own
   * datapoint followed — a save by another view is said, and nothing saved over it until reloaded.
   */
  private startCollaboration(): void {
    if (this.displayOnly || !this.atelier || this.store?.offline || this.editLock) return;
    const lock = new AtelierEditLock(this.atelier.id);
    lock.onChange = () => (this.lockHolder = lock.holder);
    lock.onLost = (holder) => {
      if (this.editMode) {
        this.editMode = false;
        this.scene?.setEditMode(false);
      }
      if (this.markersShown) {
        this.markersShown = false;
        this.scene?.setMarkersVisible(false);
        this.pinEdit = null;
      }
      this.collabNotice = lockLostMsg(holder?.user ?? '');
    };
    lock.watch();
    this.editLock = lock;
    const api = this.api;
    if (!api) return;
    try {
      // The time of the atelier's last write, not the atelier (winccoa-wui-pages#109): its document, ~200 kB, came at
      // opening and again at every save, this view's own included, in every open view. It is read for a save made
      // elsewhere only.
      // Only a value of the datapoint: the server's other messages are no save (wui-fleet-core isDpEmission).
      this.atelierSub = api.dpConnect([`MachineFleet3D_${this.atelier.id}.json:_online.._stime`], false).pipe(filter(isDpEmission)).subscribe({
        next: () => void this.onAtelierWritten(api, lock.client),
        error: () => {
          // Live channel dropped: no word of others' saves until it is back.
        }
      });
    } catch {
      // Backend not connected.
    }
  }

  /** The atelier's datapoint written: this view's save, or someone else's, whose revision and author are read. */
  private async onAtelierWritten(api: OaRxJsApi, client: string): Promise<void> {
    const now = Date.now();
    this.ownWrites = this.ownWrites.filter((sent) => now - sent < OWN_WRITE_MS);
    if (this.ownWrites.length > 0) {
      this.ownWrites.shift();
      return;
    }
    try {
      const raw: unknown = await firstValueFrom(api.dpGet(`MachineFleet3D_${this.atelier.id}.json`));
      const value = raw && typeof raw === 'object' && !Array.isArray(raw) && 'value' in raw ? (raw as { value: unknown }).value : raw;
      const change = remoteChange(value, this.baseRevision, client);
      if (change) this.remoteSave = { by: change.by, at: change.at };
    } catch {
      // Not readable now: the next write tells again.
    }
  }

  private stopCollaboration(): void {
    this.atelierSub?.unsubscribe();
    this.atelierSub = null;
    this.editLock?.dispose();
    this.editLock = null;
  }

  /** Edit mode or the markers about to come on: the atelier's edit lock, unless someone else holds it. */
  private async takeLock(): Promise<boolean> {
    if (this.remoteSave) {
      // Changed by someone else since opened: reload first, or the edit would erase their change.
      this.collabNotice = remoteSaveMsg(this.remoteSave.by, this.remoteSave.at);
      return false;
    }
    if (!this.editLock) return true;
    const ok = await this.editLock.acquire();
    if (!ok) this.collabNotice = lockHolderMsg(this.editLock.holder?.user ?? '', this.editLock.holder?.since ?? '');
    return ok;
  }

  /** Edit mode and markers both off: the lock given back for the others. */
  private async giveLockBackIfIdle(): Promise<void> {
    if (!this.editMode && !this.markersShown) await this.editLock?.release();
  }

  /** The atelier reloaded as saved now (#402): the page opens it again. */
  private reloadAtelier(): void {
    this.dispatchEvent(new CustomEvent('wui:reload', { bubbles: true, composed: true }));
  }

  private renderCollab(): TemplateResult | typeof nothing {
    if (this.displayOnly) return nothing;
    const parts: TemplateResult[] = [];
    if (this.remoteSave) {
      parts.push(html`<div class="collab collab--warn" role="status">
        <span>${remoteSaveMsg(this.remoteSave.by, this.remoteSave.at)}</span>
        <ix-button variant="primary" @click=${() => this.reloadAtelier()}>${localize(reloadAtelierLabel)}</ix-button>
      </div>`);
    } else if (this.lockHolder && !this.editLock?.held) {
      parts.push(html`<div class="collab" role="status"><span>${lockHolderMsg(this.lockHolder.user, this.lockHolder.since)}</span></div>`);
    }
    if (this.collabNotice && !this.remoteSave) {
      parts.push(html`<div class="collab collab--warn" role="status">
        <span>${this.collabNotice}</span>
        <ix-icon-button icon="close" ghost size="16" @click=${() => (this.collabNotice = '')}></ix-icon-button>
      </div>`);
    }
    return parts.length ? html`${parts}` : nothing;
  }

  /** A click on the floor, markers shown (#379): a new marker there, numbered, renamed by clicking it (#63). */
  private addMarker(x: number, z: number): void {
    this.pinEdit = null;
    const label = `${localize(MSG.markers.newLabel)} ${nextMarkerNumber(this.markers)}`;
    this.onMarkers([...this.markers, { id: `mk-${Date.now()}`, label, x, z }]);
  }

  /** A pin clicked (markers shown, #379): its editor (name, delete) opens beside it. */
  private openPinEdit(id: string, clientX: number, clientY: number): void {
    const marker = this.markers.find((k) => k.id === id);
    if (!marker) return;
    const rect = this.viewportEl.getBoundingClientRect();
    this.pinEdit = { id, x: clientX - rect.left, y: clientY - rect.top, label: marker.label };
  }

  private renderPinEdit(): TemplateResult {
    const edit = this.pinEdit;
    if (!edit) return html``;
    const commit = (): void => {
      const label = edit.label.trim();
      if (label) this.onMarkers(this.markers.map((k) => (k.id === edit.id ? { ...k, label } : k)));
      this.pinEdit = null;
    };
    const remove = (): void => {
      this.onMarkers(this.markers.filter((k) => k.id !== edit.id));
      this.pinEdit = null;
    };
    return html`
      <div class="pin-edit" style="left: ${edit.x + 12}px; top: ${edit.y + 12}px">
        <ix-input
          label=${localize(MSG.markers.label)}
          .value=${edit.label}
          @valueChange=${(e: CustomEvent<string>) => (this.pinEdit = { ...edit, label: String(e.detail) })}
          @keydown=${(e: KeyboardEvent) => {
            if (e.key === 'Enter') commit();
            else if (e.key === 'Escape') this.pinEdit = null;
          }}
        ></ix-input>
        <ix-icon-button ghost size="16" icon="check" title=${localize(MSG.view.confirm)} @click=${commit}></ix-icon-button>
        <ix-icon-button ghost size="16" icon="trashcan" title=${localize(MSG.markers.remove)} @click=${remove}></ix-icon-button>
        <ix-icon-button ghost size="16" icon="close" title=${localize(MSG.markers.close)} @click=${() => (this.pinEdit = null)}></ix-icon-button>
      </div>
    `;
  }

  private onMachineMove(id: string, x: number, z: number): void {
    // Moved by the user: placed, so its "à placer" mark goes (saved with the atelier).
    this.machines = this.machines.map((m) =>
      m.id === id ? placeMachine(m, Math.round(x * 10) / 10, Math.round(z * 10) / 10) : m
    );
    this.scene?.updateMachineLive(id, { toPlace: undefined });
    this.scheduleSave();
  }

  /** The display toggles shown: the atelier's, with the viewer's own over them. */
  private get shownDisplay(): DisplayConfig {
    return { ...this.display, ...this.userDisplay };
  }

  /**
   * A display toggle: in edit mode it changes the atelier's own (everyone's default, saved with
   * the atelier); otherwise only the viewer's, kept in their user settings.
   */
  private toggleDisplay(key: keyof AtelierDisplayPrefs): void {
    const value = !this.shownDisplay[key];
    const others = { ...this.userDisplay };
    delete others[key];
    if (this.editMode && this.editable) {
      this.display = { ...this.display, [key]: value };
      this.userDisplay = others;
      this.scheduleSave();
    } else {
      this.userDisplay = { ...others, [key]: value };
    }
    saveDisplayPrefs(this.atelier.id, this.userDisplay);
    this.applyDisplay();
  }

  private onBuilding(building: BuildingConfig): void {
    this.building = building;
    this.scene?.setBuilding(building);
    this.buildingOpen = false;
    this.scheduleSave();
  }

  /** "Add a symbol": the wizard, with the site's machines (#381) and the other ateliers' symbols to copy (#67). */
  private async openWizard(): Promise<void> {
    if (!this.editable) return;
    this.wizardOpen = true;
    this.otherSymbols = [];
    void this.loadSiteSymbols();
    if (!this.store) return;
    try {
      const ateliers = await this.store.listAteliers();
      this.otherSymbols = ateliers
        .filter((a) => a.id !== this.atelier.id)
        .flatMap((a) => a.machines.map((machine) => ({ atelier: a.name, machine })));
    } catch {
      // Backend unreachable: the other sources stay usable.
    }
  }

  /**
   * A symbol from the wizard: a copy of another atelier's or a new one gets a new id (`keepId`: the id is the
   * site's machine); not bound to a marker, "à placer" at the centre of the floor, shown at once.
   */
  private onAddSymbol(source: MachineDef, keepId: boolean): void {
    if (!this.editable) return;
    if (keepId && this.machines.some((m) => m.id === source.id)) return;
    // A symbol's name is unique in its atelier (#276): a taken one gets the first free « (n) ».
    const name = uniqueName(source.name, this.machines);
    const def: MachineDef = { ...source, name, id: keepId ? source.id : `machine-${Date.now()}`, x: 0, z: 0, toPlace: true };
    delete def.markerId;
    delete def.bubbleOffset;
    this.machines = [...this.machines, def];
    this.wizardOpen = false;
    this.rebuildMachines();
    this.onFocus(def.id);
  }

  /** Symbols imported by the wizard (winccoa-fra-msp-stma#338), added by `applyImport` (symbol-import.ts); one save. */
  private onImportSymbols(imp: SymbolImport): void {
    if (!this.editable) return;
    const r = applyImport(this.machines, this.mappings, imp, Date.now());
    if (r.mappingsAdded) {
      this.mappings = r.mappings;
      this.applyStateColors();
    }
    this.machines = r.machines;
    this.wizardOpen = false;
    this.rebuildMachines();
    if (r.focus) this.onFocus(r.focus);
  }

  private onEdit(id: string): void {
    if (this.displayOnly) return;
    const m = this.machines.find((x) => x.id === id);
    if (m) this.editing = { ...m, kpis: (m.kpis ?? []).map((k) => ({ ...k })) };
  }

  private onMachineApply(machine: MachineDef): void {
    // A position changed in the dialog places the machine too.
    this.machines = this.machines.map((m) => {
      if (m.id !== machine.id) return m;
      const moved = machine.toPlace && (machine.x !== m.x || machine.z !== m.z);
      return moved ? placeMachine(machine, machine.x, machine.z) : machine;
    });
    this.editing = null;
    this.rebuildMachines();
  }

  /** A hidden machine shown again from the list (#280). */
  private onShowMachine(id: string): void {
    if (!this.editable) return;
    this.machines = this.machines.map((m) => (m.id === id ? { ...m, hidden: undefined } : m));
    this.rebuildMachines();
  }

  private onDelete(id: string): void {
    if (!this.editable) return;
    this.machines = this.machines.filter((m) => m.id !== id);
    if (this.selectedId === id) this.selectedId = null;
    this.rebuildMachines();
  }

  private onMappings(mappings: StateMapping[]): void {
    this.mappings = mappings;
    this.mappingOpen = false;
    this.applyStateColors();
    this.resubscribeDps();
    this.scheduleSave();
  }

  /**
   * New markers, placed, renamed, deleted or dragged as pins (markers shown, #379): the machines bound to a
   * moved marker follow it (SDS 2.2 SL-IMP-02).
   */
  private onMarkers(markers: PlacementMarker[]): void {
    this.machines = followMarkers(this.machines, this.markers, markers);
    this.markers = markers;
    this.scene?.setMarkers(markers);
    this.rebuildMachines();
  }

  private onMarkerMove(id: string, x: number, z: number): void {
    this.onMarkers(this.markers.map((k) => (k.id === id ? { ...k, x, z } : k)));
  }

  private onThresholds(thresholds: TrsThresholds[]): void {
    this.thresholds = thresholds;
    this.thresholdsOpen = false;
    this.scheduleSave();
  }

  private applyDisplay(): void {
    const shown = this.shownDisplay;
    this.scene?.setRoofVisible(shown.roof);
    this.scene?.setLabelsEnabled(shown.labels);
    this.scene?.setAlertOnly(shown.alertOnly);
    // The atelier's own setting, never a viewer's (#56).
    this.scene?.setBubblesOnHover(this.display.bubblesOnHover === true);
  }

  /**
   * A bubble moved / resized by hand in edit mode, or back to automatic (null): saved in the atelier (#59). Outside
   * edit mode, `personal`: the viewer's own bubble, kept in their settings only (winccoa-fra-msp-stma#400).
   */
  private onBubbleEdit(id: string, patch: BubblePatch, personal = false): void {
    if (personal) {
      savePersonalBubble(this.atelier.id, id, { offset: patch.bubbleOffset, size: patch.bubbleSize });
      return;
    }
    this.machines = this.machines.map((m) => {
      if (m.id !== id) return m;
      const next = { ...m };
      if (patch.bubbleScale === null) delete next.bubbleScale;
      else if (patch.bubbleScale !== undefined) next.bubbleScale = patch.bubbleScale;
      if (patch.bubbleSize === null) delete next.bubbleSize;
      else if (patch.bubbleSize !== undefined) next.bubbleSize = patch.bubbleSize;
      if (patch.bubbleOffset === null) delete next.bubbleOffset;
      else if (patch.bubbleOffset !== undefined) next.bubbleOffset = patch.bubbleOffset;
      return next;
    });
    this.scheduleSave();
  }

  /** Edit toolbar: bubbles always shown, or on hover only — for this atelier and everyone (#56). */
  private toggleBubblesOnHover(): void {
    this.display = { ...this.display, bubblesOnHover: !this.display.bubblesOnHover };
    this.applyDisplay();
    this.scheduleSave();
  }

  private rebuildMachines(): void {
    this.scene?.setMachines(this.machines);
    this.applyAliRisk();
    this.resubscribeDps();
    this.scheduleSave();
  }

  private back(): void {
    this.dispatchEvent(new CustomEvent('wui:back', { bubbles: true, composed: true }));
  }

  private startRename(): void {
    this.renaming = true;
  }

  private onRenameKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') this.commitRename();
    else if (e.key === 'Escape') {
      this.renaming = false;
      this.atelierName = this.atelier.name;
    }
  }

  private commitRename(): void {
    this.renaming = false;
    const name = this.atelierName.trim();
    if (name === '') {
      this.atelierName = this.atelier.name;
      return;
    }
    this.atelierName = name;
    this.scheduleSave();
  }

  /** Deletion confirmed with its reason, which goes to the audit trail. */
  private confirmDelete(reason: string): void {
    this.confirmDeleteOpen = false;
    this.dispatchEvent(new CustomEvent('wui:remove', { detail: { reason }, bubbles: true, composed: true }));
  }

  private vpList(scope: VpScope): Viewpoint[] {
    return scope === 'public' ? this.viewpoints : this.myViews.viewpoints;
  }

  private vpDefaultId(scope: VpScope): string {
    return scope === 'public' ? this.defaultViewpointId : (this.myViews.defaultViewpointId ?? '');
  }

  /** New list (and default) of a scope: the atelier's saved with it, the user's in their settings. */
  private setVps(scope: VpScope, list: Viewpoint[], defaultId: string): void {
    const def = list.some((v) => v.id === defaultId) ? defaultId : '';
    if (scope === 'public') {
      if (!this.publicViewsWritable) return;
      this.viewpoints = list;
      this.defaultViewpointId = def;
      this.scheduleSave();
      return;
    }
    this.myViews = def ? { viewpoints: list, defaultViewpointId: def } : { viewpoints: list };
    saveUserViews(this.atelier.id, this.myViews);
  }

  /** Save the current camera (and its 2D / 3D mode) as a new viewpoint of the scope. */
  private saveViewpoint(scope: VpScope): void {
    if (!this.scene) return;
    const pose = this.scene.captureView();
    const list = this.vpList(scope);
    const vp: Viewpoint = {
      id: `vp-${Date.now()}`,
      name: `${localize(MSG.view.viewLabel)} ${list.length + 1}`,
      pos: pose.pos,
      target: pose.target,
      mode: this.cameraMode
    };
    this.setVps(scope, [...list, vp], this.vpDefaultId(scope));
  }

  private applyViewpoint(vp: Viewpoint): void {
    if (vp.mode === '2d') {
      this.switchCamera('2d');
    } else {
      // A viewpoint seen at an angle cannot be shown in the plan: it returns to 3D (#57).
      const topDown = Math.hypot(vp.pos[0] - vp.target[0], vp.pos[2] - vp.target[2]) < 0.1 * Math.abs(vp.pos[1] - vp.target[1]);
      if (this.cameraMode === '2d' && (!topDown || vp.mode === '3d')) this.switchCamera('3d');
    }
    this.scene?.applyView(vp.pos, vp.target);
  }

  /** Overwrite a saved viewpoint's pose (and mode) with the current camera. */
  private updateViewpoint(id: string, scope: VpScope): void {
    if (!this.scene) return;
    const pose = this.scene.captureView();
    const list = this.vpList(scope).map((v) =>
      v.id === id ? { ...v, pos: pose.pos, target: pose.target, mode: this.cameraMode } : v
    );
    this.setVps(scope, list, this.vpDefaultId(scope));
  }

  /** The viewpoint applied on load: the user's own default, else the atelier's. */
  private defaultViewpoint(): Viewpoint | undefined {
    const mine = this.myViews.defaultViewpointId;
    const own = mine ? this.myViews.viewpoints.find((v) => v.id === mine) : undefined;
    if (own) return own;
    return this.defaultViewpointId
      ? this.viewpoints.find((v) => v.id === this.defaultViewpointId)
      : undefined;
  }

  /** When the view first loads: the viewer's last camera of this atelier, else the default viewpoint, else the opening view (#70). */
  private applyDefaultViewpoint(): void {
    if (!this.restoreLastView()) this.goHome();
  }

  /**
   * The viewer's last camera of this atelier and its 2D / 3D mode (their user settings), put back once when the
   * atelier opens (winccoa-fra-msp-stma#367); false when there is none (or in display-only mode, where the host frames the view).
   */
  private restoreLastView(): boolean {
    if (this.displayOnly || this.lastViewRestored || !this.scene) return false;
    const camera = loadViewPrefs(this.atelier.id).camera;
    if (!camera) return false;
    this.lastViewRestored = true;
    this.applyViewpoint({ id: '', name: '', ...camera });
    this.reframe.viewpointApplied();
    return true;
  }

  /** The user moved the camera: no reframing on a resize (#72), and the camera remembered once it settles. */
  private onUserMove(): void {
    this.reframe.userMoved();
    this.cameraMovedByUser = true;
    this.scheduleViewSave();
  }

  /** Remember the viewer's camera once it has settled (after a glide), not at every step of a drag. */
  private scheduleViewSave(): void {
    if (this.displayOnly) return;
    clearTimeout(this.viewSaveTimer);
    this.viewSaveTimer = window.setTimeout(() => {
      this.viewSaveTimer = 0;
      this.saveLastView();
    }, VIEW_SAVE_DELAY_MS);
  }

  /** The camera now and its 2D / 3D mode, as the viewer's last view of this atelier (their user settings). */
  private saveLastView(): void {
    if (!this.scene || this.displayOnly || !this.atelier) return;
    const pose = this.scene.captureView();
    saveViewPrefs(this.atelier.id, { camera: { pos: pose.pos, target: pose.target, mode: this.cameraMode } });
  }

  /** The machine panel opened or closed: remembered for this atelier (the viewer's settings). */
  private togglePanel(): void {
    this.panelOpen = !this.panelOpen;
    if (!this.displayOnly) saveViewPrefs(this.atelier.id, { panel: this.panelOpen });
  }

  /** "Reset view" button: back to the scene's start, remembered as the viewer's last camera. */
  private resetView(): void {
    this.scene?.resetView();
    this.scheduleViewSave();
  }

  /** "Default view" button: as on load ({@link goHome}), remembered as the viewer's last camera. */
  private goHomeByUser(): void {
    this.goHome();
    this.scheduleViewSave();
  }

  /**
   * Home button (and load): the user's default viewpoint, else the atelier's public one, else the
   * opening view — the atelier's own, else the module's — framed on the placed symbols (#70).
   * `want3d` (the 3D toggle): an opening view without perspective opens with perspective instead.
   */
  private goHome(want3d = false): void {
    const vp = this.defaultViewpoint();
    const mine = this.myViews.defaultViewpointId;
    const opening = resolveOpeningView({
      userViewpoint: Boolean(vp && mine && vp.id === mine),
      publicViewpoint: Boolean(vp),
      atelier: this.atelier.opening,
      module: this.moduleSettings
    });
    if (vp || !opening.view) {
      if (vp) this.applyViewpoint(vp);
      this.reframe.viewpointApplied();
      return;
    }
    let view = opening.view;
    if (want3d && view.mode !== 'tilted') view = { ...view, mode: 'tilted' };
    this.switchCamera(view.mode === 'tilted' ? '3d' : '2d');
    this.scene?.frameOpening(view, opening.front);
    this.reframe.opened(view, opening.front);
  }

  /**
   * A resize (#72): the opening view framed again for the new aspect, while the user has not
   * moved the camera — once per frame (a panel animating sends many resizes), placed at once.
   */
  private scheduleReframe(): void {
    if (this.reframeFrame) return;
    this.reframeFrame = requestAnimationFrame(() => {
      this.reframeFrame = 0;
      const again = this.reframe.toReframe();
      if (again) this.scene?.frameOpening(again.view, again.front, { immediate: true });
    });
  }

  /** The atelier's opening view changed (#70): stored with the atelier, shown at once. */
  private onOpening(opening: AtelierOpening): void {
    this.openingOpen = false;
    const next: Atelier = { ...this.atelier };
    if (opening.front !== undefined || opening.view) next.opening = opening;
    else delete next.opening;
    this.atelier = next;
    this.scheduleSave();
    if (!this.defaultViewpoint()) this.goHome();
  }

  /** Toggle a viewpoint as the scope's one applied on load. */
  private setDefaultViewpoint(id: string, scope: VpScope): void {
    this.setVps(scope, this.vpList(scope), this.vpDefaultId(scope) === id ? '' : id);
  }

  private deleteViewpoint(id: string, scope: VpScope): void {
    this.setVps(scope, this.vpList(scope).filter((v) => v.id !== id), this.vpDefaultId(scope));
  }

  private startVpRename(vp: Viewpoint): void {
    this.renamingVpId = vp.id;
    this.vpRenameValue = vp.name;
  }

  private onVpRenameKey(e: KeyboardEvent, vp: Viewpoint, scope: VpScope): void {
    if (e.key === 'Enter') this.commitVpRename(vp, scope);
    else if (e.key === 'Escape') this.renamingVpId = null;
  }

  private commitVpRename(vp: Viewpoint, scope: VpScope): void {
    const name = this.vpRenameValue.trim();
    this.renamingVpId = null;
    if (name === '' || name === vp.name) return;
    this.setVps(scope, this.vpList(scope).map((v) => (v.id === vp.id ? { ...v, name } : v)), this.vpDefaultId(scope));
  }

  /** This atelier as the user's own default page (their settings), or back to the public one. */
  private setMyLanding(on: boolean): void {
    this.myLanding = on;
    saveDefaultPage(on ? this.atelier.id : undefined);
  }

  /** This atelier as the public default page (role `edit`); the shell clears it on the others. */
  private setPublicLanding(on: boolean): void {
    if (!this.publicViewsWritable) return;
    this.atelier = { ...this.atelier, landing: on || undefined };
    this.scheduleSave();
  }

  private buildAtelier(): Atelier {
    return {
      ...this.atelier,
      name: this.atelierName || this.atelier.name,
      building: this.building,
      display: this.display,
      machines: this.machines,
      mappings: this.mappings,
      trsThresholds: this.thresholds,
      ...(this.markers.length > 0 || this.atelier.markers ? { markers: this.markers } : {}),
      viewpoints: this.viewpoints,
      defaultViewpointId: this.defaultViewpointId || undefined
    };
  }

  private scheduleSave(): void {
    // Display only: the view never writes the atelier (its display toggles stay local).
    if (this.displayOnly) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      // Several people on the atelier (#402): nothing saved over a save of someone else not reloaded yet, nor while
      // someone else holds the edit lock.
      if (this.remoteSave) {
        this.collabNotice = remoteSaveMsg(this.remoteSave.by, this.remoteSave.at);
        return;
      }
      if (this.lockHolder && !this.editLock?.held) {
        this.collabNotice = notSavedMsg(this.lockHolder.user);
        return;
      }
      const atelier = stamped(this.buildAtelier(), this.baseRevision, currentUserName(), this.editLock?.client ?? '');
      this.baseRevision = atelier.revision ?? this.baseRevision;
      // Its write, seen live, is this view's (#402, winccoa-wui-pages#109).
      this.ownWrites.push(Date.now());
      this.dispatchEvent(
        new CustomEvent('wui:save', { detail: atelier, bubbles: true, composed: true })
      );
    }, SAVE_DEBOUNCE_MS);
  }

  private exportAtelier(): void {
    // As saved: its configuration, not the values received live (winccoa-wui-pages#109).
    downloadJson(persistedAtelier(this.buildAtelier()), `atelier-${this.atelier.id}.json`);
  }

  private triggerImport(): void {
    this.importInput.value = '';
    this.importInput.click();
  }

  private async onImportFile(e: Event): Promise<void> {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    let imported: Partial<Atelier>;
    try {
      imported = JSON.parse(await file.text()) as Partial<Atelier>;
    } catch {
      return; // Invalid JSON — keep the current atelier.
    }
    // Keep this atelier's identity (id / dp); replace its content.
    if (imported.name) this.atelierName = imported.name;
    if (imported.building) this.building = imported.building;
    if (imported.display) this.display = imported.display;
    if (Array.isArray(imported.mappings)) this.mappings = imported.mappings;
    if (Array.isArray(imported.trsThresholds)) this.thresholds = imported.trsThresholds;
    if (Array.isArray(imported.viewpoints)) this.viewpoints = imported.viewpoints;
    this.defaultViewpointId = imported.defaultViewpointId ?? '';
    if (Array.isArray(imported.machines)) this.machines = imported.machines;
    if (Array.isArray(imported.markers)) this.markers = imported.markers;
    this.scene?.setBuilding(this.building);
    this.scene?.setMarkers(this.markers);
    this.applyDisplay();
    this.rebuildMachines();
    // Saved as any other edit: an import only shown would come back as before at the next opening.
    this.scheduleSave();
  }

  // --- live datapoint binding ------------------------------------------------

  private resolveApi(): OaRxJsApi | null {
    try {
      return container.resolve<OaRxJsApi>(OaRxJsApi);
    } catch {
      return null;
    }
  }

  /**
   * What a line shown through its segment or its table shows now (`key`: `<machine id>#<line index>`), from the
   * line's own value and its table's, whichever arrived first; undefined for a line shown as its own value.
   */
  private lineValue(kpi: Kpi, key: string): string | undefined {
    const table = lineTable(kpi);
    return translatedValue(this.lineSources.get(key), kpi, table ? this.lookupTables.get(normDp(table)) : undefined);
  }

  /**
   * Follow exactly the tables the lines need (winccoa-wui-pages#107): a table still needed stays followed — a
   * reference that changes (#376) resubscribes the lots, not the tables —, a new one is followed, one no longer
   * needed is let go. Each one is a single `dpConnect` shared with the other views of the page (SharedFollowSet).
   */
  private followTables(api: OaRxJsApi, tables: ReadonlySet<string>): void {
    this.tableFollows ??= new SharedFollowSet(api, (key, value) => this.onTable(key, value), normDp);
    for (const key of this.tableFollows.sync(tables)) this.lookupTables.delete(key);
  }

  /** A table received: every line translated through it shows its row again. */
  private onTable(key: string, value: unknown): void {
    this.lookupTables.set(key, value);
    let touched = false;
    for (const machine of this.machines) {
      const kpis = machine.kpis ?? [];
      let changed = false;
      for (const [index, kpi] of kpis.entries()) {
        const table = lineTable(kpi);
        const line = `${machine.id}#${index}`;
        // A line whose own value has not come yet shows its row when it comes (applyDpValue).
        if (!table || normDp(table) !== key || !this.lineSources.has(line)) continue;
        kpi.value = this.lineValue(kpi, line) ?? '';
        changed = true;
      }
      if (!changed) continue;
      this.scene?.updateMachineLive(machine.id, { kpis });
      touched = true;
    }
    if (touched) this.machines = [...this.machines];
  }

  /**
   * Follow the live datapoints of the machines as they are now (winccoa-wui-pages#109): their references first, in a
   * group of their own; then, once a machine's references are known, its own group — its state inputs, stop-cause
   * sources, information datapoints, server KPIs and the lines it shows. A group whose datapoints did not change stays
   * open (nothing sent again): a reference naming another datapoint redoes its machine only. The values already
   * received are given again to the targets rebuilt here.
   */
  private resubscribeDps(): void {
    const plan = livePlan(this.machines, this.refValues);
    this.dpTargets = plan.targets;
    this.liveInputs = new Map();
    this.liveCauses = new Map();
    this.lineSources = new Map();
    // Through a reference without a value: nothing shown, rather than the last value of another datapoint (#376).
    for (const u of plan.unresolved) {
      const def = this.machines.find((m) => m.id === u.machineId);
      if (!def) continue;
      for (const i of u.kpiIndexes) if (def.kpis?.[i]) delete def.kpis[i].value;
      for (const field of u.fields) delete def[field];
    }
    const api = this.api;
    if (!api || this.livePaused) return;
    this.followTables(api, plan.tables);
    this.liveFollow ??= new GroupedFollow(api, (data) => this.onDpData(data), { onMissing: (dps) => this.onMissingDps(dps) });
    this.liveFollow.sync(plan.groups);
    this.waitForRefs(plan.refs);
    let touched = this.replayValues();
    if (this.markNoData(this.withInput())) touched = true;
    if (touched) this.machines = [...this.machines];
  }

  /** The machine's references all have a value, or are known to name nothing. */
  private refsKnown(def: MachineDef): boolean {
    return refTargets(def).every((dpe) => this.refValues.has(normDp(dpe)));
  }

  /**
   * The values already received, given to the targets as they are now: a group kept open sends nothing again. The
   * values of the datapoints no longer followed are forgotten.
   */
  private replayValues(): boolean {
    let touched = false;
    for (const key of [...this.lastValues.keys()]) {
      const targets = this.dpTargets.get(key);
      if (!targets) {
        this.lastValues.delete(key);
        continue;
      }
      const raw = this.lastValues.get(key);
      for (const target of targets) if (target.kind !== 'ref' && this.applyDpValue(target, raw)) touched = true;
    }
    return touched;
  }

  /** A reference that does not answer (channel down, refused) does not hold its machine: after a while, it names nothing. */
  private waitForRefs(refs: readonly string[]): void {
    if (this.refsWaitTimer || refs.every((dpe) => this.refValues.has(normDp(dpe)))) return;
    this.refsWaitTimer = window.setTimeout(() => {
      this.refsWaitTimer = 0;
      let changed = false;
      for (const dpe of refs) {
        if (this.refValues.has(normDp(dpe))) continue;
        this.refValues.set(normDp(dpe), '');
        changed = true;
      }
      if (changed) this.scheduleResubscribe();
    }, REFS_WAIT_MS);
  }

  /**
   * Datapoints refused alone (missing, not readable), left out of their group by `connectChecked`: a reference among
   * them names nothing, and a machine with no other input shows no data — as the `dpGet` read did before.
   */
  private onMissingDps(dps: string[]): void {
    let refsChanged = false;
    for (const dp of dps) {
      const key = normDp(dp);
      this.missingDps.add(key);
      for (const target of this.dpTargets.get(key) ?? []) {
        if (target.kind !== 'ref' || !target.ref || this.refValues.has(target.ref)) continue;
        this.refValues.set(target.ref, '');
        refsChanged = true;
      }
    }
    if (refsChanged) this.scheduleResubscribe();
    if (this.markNoData(this.withInput())) this.machines = [...this.machines];
  }

  /** The machines not to show without data: one of their inputs exists, or their references are not known yet. */
  private withInput(): Set<string> {
    const out = new Set<string>();
    for (const def of this.machines) if (!this.refsKnown(def)) out.add(def.id);
    for (const [key, targets] of this.dpTargets) {
      if (this.missingDps.has(key)) continue;
      for (const target of targets) if (target.kind === 'input') out.add(target.machineId);
    }
    return out;
  }

  /** Close every live subscription, tables included; the values received stay shown. */
  private stopLive(): void {
    this.liveFollow?.stop();
    this.liveFollow = null;
    clearTimeout(this.refsWaitTimer);
    this.refsWaitTimer = 0;
    this.tableFollows?.stop();
    this.tableFollows = null;
  }

  private readonly onTabVisibility = (): void => {
    this.tabHidden = document.hidden;
    this.watchAttention();
  };

  /**
   * Nobody looking at the view — its tab hidden, or the view off screen — for {@link LIVE_PAUSE_MS}: its live data
   * stops (winccoa-wui-pages#109); looked at again, it follows them anew, their current values first.
   */
  private watchAttention(): void {
    if (!this.tabHidden && this.onScreen) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = 0;
      if (this.livePaused) {
        this.livePaused = false;
        if (this.scene) this.resubscribeDps();
      }
      return;
    }
    if (this.livePaused || this.pauseTimer) return;
    this.pauseTimer = window.setTimeout(() => {
      this.pauseTimer = 0;
      this.livePaused = true;
      this.stopLive();
    }, LIVE_PAUSE_MS);
  }

  private resolvedCache: { src: Machine; key: string; out: Machine } | null = null;

  /** A symbol as its references name its bindings now (#376), the same object while they do not change. */
  private resolvedForView(m: Machine): Machine {
    const key = refTargets(m).map((d) => `${d}=${this.refValues.get(normDp(d)) ?? ''}`).join('|');
    if (this.resolvedCache?.src === m && this.resolvedCache.key === key) return this.resolvedCache.out;
    const out = resolveMachine(m, (dpe) => this.refValues.get(normDp(dpe)));
    this.resolvedCache = { src: m, key, out };
    return out;
  }

  /** Subscribe again once the values being received are handled (a reference changed, #376). */
  private scheduleResubscribe(): void {
    if (this.resubscribeTimer) return;
    this.resubscribeTimer = window.setTimeout(() => {
      this.resubscribeTimer = 0;
      if (this.scene) this.resubscribeDps();
    }, 0);
  }

  /**
   * The symbols none of whose state inputs is readable (none bound, none existing) have no state: shown and
   * counted as not connected ({@link NO_DATA_STATE}, winccoa-fra-msp-stma#370), never with the state stored with them — production
   * for a new or imported symbol. `withInput`: the symbols with at least one readable state input.
   */
  private markNoData(withInput: ReadonlySet<string>): boolean {
    let touched = false;
    for (const m of this.machines) {
      if (withInput.has(m.id) || m.state === NO_DATA_STATE) continue;
      m.state = NO_DATA_STATE;
      this.scene?.updateMachineLive(m.id, { state: m.state });
      touched = true;
    }
    return touched;
  }

  private onDpData(data: DpEmission): void {
    let touched = false;
    for (const [i, dp] of data.dp.entries()) {
      const key = normDp(dp);
      this.lastValues.set(key, data.value[i]);
      this.missingDps.delete(key);
      for (const target of this.dpTargets.get(key) ?? []) {
        if (this.applyDpValue(target, data.value[i])) touched = true;
      }
    }
    if (touched) this.scheduleLiveRender();
  }

  /**
   * A new array reference, at most every LIVE_RENDER_MS, so the counts, the filter bar, the machine-list drawer
   * (mf-config-panel) and the detail card re-render with the updated in-place state / KPI values.
   */
  private scheduleLiveRender(): void {
    if (this.liveRenderTimer) return;
    this.liveRenderTimer = window.setTimeout(() => {
      this.liveRenderTimer = 0;
      this.machines = [...this.machines];
    }, LIVE_RENDER_MS);
  }

  private applyDpValue(target: DpTarget, raw: unknown): boolean {
    const machine = this.machines.find((m) => m.id === target.machineId);
    if (!machine) return false;
    if (target.kind === 'ref' && target.ref) {
      // A reference names another datapoint (a machine reassigned): its bindings subscribed anew (#376).
      const next = refValue(raw);
      if (this.refValues.get(target.ref) !== next) {
        this.refValues.set(target.ref, next);
        this.scheduleResubscribe();
      }
      return false;
    }
    if (target.kind === 'input' && target.input !== undefined) {
      this.liveInputs.set(machine.id, { ...this.liveInputs.get(machine.id), [target.input]: raw });
      return this.applyLiveState(machine);
    }
    if (target.kind === 'cause' && target.cause !== undefined) {
      const causes = [...(this.liveCauses.get(machine.id) ?? [])];
      causes[target.cause] = raw;
      this.liveCauses.set(machine.id, causes);
      return this.applyLiveState(machine);
    }
    if (target.kind === 'kpi') {
      const kpis = machine.kpis ?? [];
      const kpi = kpis[target.kpiIndex ?? -1];
      if (!kpi) return false;
      const key = `${machine.id}#${target.kpiIndex}`;
      if (kpi.segment || kpi.lookup) this.lineSources.set(key, scalarValue(raw));
      kpi.value = this.lineValue(kpi, key) ?? scalarValue(raw);
      this.scene?.updateMachineLive(machine.id, { kpis });
      return true;
    }
    if (target.kind === 'kpiCalc') {
      const id = target.kpiCalcId;
      if (id == null) return false;
      const value = toNumber(raw);
      const kpiCalcValues = { ...machine.kpiCalcValues, [id]: value };
      machine.kpiCalcValues = kpiCalcValues;
      // Colour TRS values by their threshold band (value is already a percentage).
      let kpiCalcColors = machine.kpiCalcColors;
      const kpi = (machine.kpiCalcs ?? []).find((k) => k.id === id);
      if (kpi?.type === 'TRS') {
        const config = this.thresholds.find((t) => t.id === kpi.thresholdId) ?? this.thresholds[0];
        kpiCalcColors = { ...machine.kpiCalcColors, [id]: resolveTrsColor(config, value) };
        machine.kpiCalcColors = kpiCalcColors;
      }
      this.scene?.updateMachineLive(machine.id, { kpiCalcValues, kpiCalcColors });
      return true;
    }
    if (target.kind === 'comm') {
      machine.connected = resolveConnected(raw);
      this.scene?.updateMachineLive(machine.id, { connected: machine.connected });
      return true;
    }
    if (target.kind === 'tilt') {
      const angle = toNumber(raw);
      machine.tiltAngle = angle;
      const TILT_INVERT_MAX = 90;
      const effective = machine.tiltInvert ? TILT_INVERT_MAX - angle : angle;
      this.scene?.updateMachineLive(machine.id, { tiltAngle: effective });
      return true;
    }
    // Production tracking DPs (work order, operation, alarm code).
    const value = scalarValue(raw);
    if (target.kind === 'workOrder') {
      machine.workOrder = value;
      this.scene?.updateMachineLive(machine.id, { workOrder: value });
    } else if (target.kind === 'alarmCode') {
      machine.alarmCode = value;
      this.scene?.updateMachineLive(machine.id, { alarmCode: value });
    } else {
      machine.operation = value;
      this.scene?.updateMachineLive(machine.id, { operation: value });
    }
    return true;
  }
}

// eslint-disable-next-line max-lines-per-function -- single stylesheet literal
function viewStyles() {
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
    .ai-strip {
      display: block;
      padding: 0.5rem 0.75rem 0;
    }
    .topbar {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 0.75rem;
    }
    .topbar .title {
      flex: 0 1 auto;
      min-width: 4rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .topbar .title-input {
      min-width: 12rem;
    }
    .topbar-spacer {
      flex: 1;
    }
    .stage {
      display: flex;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    .viewport {
      position: relative;
      flex: 1;
      min-width: 0;
      overflow: hidden;
      border-radius: var(--theme-default-border-radius);
    }
    canvas:focus:not(:focus-visible) {
      outline: none;
    }
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      touch-action: none;
    }
    .overlay-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .toolbar {
      display: flex;
      gap: 0.25rem;
      flex-shrink: 0;
    }
    .import-input {
      display: none;
    }
    .collab {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.4rem 0.75rem;
      border-bottom: 1px solid var(--theme-color-soft-bdr);
      background: color-mix(in srgb, var(--theme-color-info) 14%, transparent);
    }
    .collab--warn {
      background: color-mix(in srgb, var(--theme-color-warning) 22%, transparent);
    }
    .collab span {
      flex: 1;
    }
    .filters {
      padding: 0.4rem 0.75rem;
      border-bottom: 1px solid var(--theme-color-soft-bdr);
    }
    .viewbar {
      position: absolute;
      bottom: 0.75rem;
      left: 50%;
      transform: translateX(-50%);
      z-index: 7;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 0.25rem;
      max-width: 70%;
      padding: 0.2rem 0.75rem;
      border-radius: 999px;
      background: color-mix(in srgb, var(--theme-color-1) 55%, transparent);
      backdrop-filter: blur(3px);
      opacity: 0.7;
      transition: opacity 0.15s ease;
    }
    .viewbar:hover {
      opacity: 1;
    }
    .viewbar-icon {
      color: var(--theme-color-soft-text);
      margin: 0 0.2rem;
    }
    .nav {
      position: absolute;
      z-index: 7;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.25rem;
      padding: 0.2rem;
      background: transparent;
      border: none;
      box-shadow: none;
      opacity: 0.5;
      transition: opacity 0.15s ease;
    }
    .nav--bottom-right {
      bottom: 0.75rem;
      right: 0.75rem;
    }
    .nav--bottom-left {
      bottom: 0.75rem;
      left: 0.75rem;
    }
    .nav--top-right {
      top: 0.75rem;
      right: 0.75rem;
    }
    .nav--top-left {
      top: 0.75rem;
      left: 0.75rem;
    }
    .nav:hover {
      opacity: 1;
    }
    .nav-pad {
      display: grid;
      grid-template-columns: repeat(3, auto);
      gap: 0.05rem;
      justify-items: center;
      align-items: center;
    }
    .nav-zoom {
      display: flex;
      gap: 0.25rem;
    }
    .nav-views {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem;
      justify-content: center;
      max-width: 9.5rem;
    }
    .mode-toggle {
      display: flex;
      width: 4.75rem;
      margin: 0.25rem auto 0;
      border: 1px solid var(--theme-color-primary);
      border-radius: var(--theme-default-border-radius);
      overflow: hidden;
    }
    .mode-btn {
      flex: 1;
      padding: 0.2rem 0;
      font-size: 0.72rem;
      font-weight: 600;
      border: none;
      background: transparent;
      color: var(--theme-color-primary);
      cursor: pointer;
    }
    .mode-btn--on {
      background: var(--theme-color-primary);
      color: var(--theme-color-primary-contrast, #fff);
    }
    .stats {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-left: 0.75rem;
      font-weight: 700;
      white-space: nowrap;
    }
    .stat {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      color: var(--theme-color-std-text);
    }
    .stat__dot {
      width: 0.65rem;
      height: 0.65rem;
      border-radius: 50%;
      background: var(--c);
    }
    .stat__label {
      font-weight: 400;
      color: var(--theme-color-soft-text);
    }
    .stat--fault {
      --c: var(--theme-color-alarm);
    }
    .stat--stop {
      --c: var(--theme-color-warning);
    }
    .stat--prod {
      --c: var(--theme-color-success);
    }
    .stat--offline {
      --c: var(--theme-color-neutral);
    }
    .mf-label__resize,
    .mf-label__reset {
      display: none;
    }
    .mf-label,
    .mf-dot,
    .mf-pin {
      /* The fingers drag a bubble, a dot or a pin, never the page under it (#399). */
      touch-action: none;
    }
    .mf-label--editable {
      cursor: move;
      overflow: visible;
    }
    /* Outside edit mode, the viewer's own bubble (#400): its handles show under the pointer. */
    .mf-label--personal:hover {
      overflow: visible;
    }
    .mf-label--editable .mf-label__resize,
    .mf-label--personal:hover .mf-label__resize {
      display: block;
      position: absolute;
      right: -0.3rem;
      bottom: -0.3rem;
      width: 0.8rem;
      height: 0.8rem;
      cursor: nwse-resize;
      background: var(--theme-color-primary);
      border-radius: 2px;
    }
    .mf-label--editable.mf-label--manual .mf-label__reset,
    .mf-label--personal.mf-label--own:hover .mf-label__reset {
      display: block;
      position: absolute;
      top: -0.6rem;
      right: -0.6rem;
      width: 1.2rem;
      height: 1.2rem;
      padding: 0;
      font-size: 0.8rem;
      line-height: 1;
      cursor: pointer;
      color: var(--theme-color-std-text);
      background: var(--theme-color-2);
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: 50%;
    }
    .vp-pages {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      margin-top: 0.5rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--theme-color-soft-bdr);
      font-size: 0.85rem;
    }
    .pin-edit {
      position: absolute;
      z-index: 10;
      display: flex;
      align-items: flex-end;
      gap: 0.25rem;
      background: var(--theme-color-2);
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: var(--theme-default-border-radius);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      padding: 0.5rem;
    }
    .mf-pin {
      position: absolute;
      top: 0;
      left: 0;
      display: flex;
      align-items: flex-end;
      gap: 0.2rem;
      /* The icon's tip on the anchor: shifted up by its height, left by half its width. */
      margin: -2rem 0 0 -1rem;
      pointer-events: auto;
      cursor: grab;
      z-index: 7;
      user-select: none;
    }
    .mf-pin__icon {
      color: var(--theme-color-alarm);
      filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.6));
    }
    .mf-pin__name {
      margin-bottom: 1.2rem;
      padding: 0.05rem 0.35rem;
      font-size: 0.75rem;
      font-weight: 700;
      white-space: nowrap;
      color: var(--theme-color-std-text);
      background: var(--theme-color-2);
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: var(--theme-default-border-radius);
    }
    .viewpoints {
      position: absolute;
      top: 0.5rem;
      left: 0.5rem;
      z-index: 9;
      width: 240px;
      max-width: 70%;
      background: var(--theme-color-2);
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: var(--theme-default-border-radius);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      padding: 0.5rem;
    }
    .vp-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.5rem;
    }
    .vp-list {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      max-height: 40vh;
      overflow-y: auto;
    }
    .vp-row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .vp-name {
      flex: 1;
      cursor: pointer;
      padding: 0.2rem 0.3rem;
      border-radius: var(--theme-default-border-radius);
      display: flex;
      align-items: center;
      gap: 0.3rem;
    }
    .vp-default-badge {
      color: var(--theme-color-primary);
    }
    .vp-input {
      flex: 1;
    }
    .vp-name:hover {
      background: var(--theme-color-1);
    }
    .drawer {
      position: relative;
      width: 340px;
      max-width: 48%;
      flex-shrink: 0;
      height: 100%;
      background: var(--theme-color-1);
      border-left: 1px solid var(--theme-color-soft-bdr);
      overflow: hidden;
    }
    .detail {
      position: absolute;
      bottom: 0.75rem;
      left: 0.75rem;
      width: 360px;
      max-width: 70%;
      background: var(--theme-color-2);
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: var(--theme-default-border-radius);
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.45);
      padding: 0.75rem;
      z-index: 8;
    }
    .detail__head {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-width: 0;
    }
    .detail__head .name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .detail__head .dot {
      width: 0.75rem;
      height: 0.75rem;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .detail__head ix-chip,
    .detail__head ix-icon-button {
      flex-shrink: 0;
    }
    .detail__kpis {
      margin-top: 0.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .detail__offline {
      margin-top: 0.5rem;
      padding: 0.3rem 0.5rem;
      border-radius: var(--theme-default-border-radius);
      font-weight: 600;
      text-align: center;
      color: var(--c, var(--theme-color-soft-text));
      border: 1px solid var(--c, var(--theme-color-soft-bdr));
      background: color-mix(in srgb, var(--c) 14%, transparent);
    }
    .detail__info {
      margin-top: 0.5rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--theme-color-soft-bdr);
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .kpi {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.25rem 0;
      border-bottom: 1px solid var(--theme-color-soft-bdr);
    }
    .kpi:last-child {
      border-bottom: none;
    }
    .kpi__label {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .kpi__value {
      flex-shrink: 0;
      text-align: right;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .dash-btn {
      display: block;
      width: 100%;
      margin-top: 0.6rem;
    }
    .muted {
      color: var(--theme-color-soft-text);
    }
    .mf-dot {
      position: absolute;
      top: 0;
      left: 0;
      width: 0.8rem;
      height: 0.8rem;
      border-radius: 50%;
      background: var(--mf-state, var(--theme-color-primary));
      border: 2px solid color-mix(in srgb, var(--mf-state, var(--theme-color-primary)) 35%, #fff);
      box-shadow: 0 0 6px rgba(0, 0, 0, 0.6);
      pointer-events: auto;
      cursor: pointer;
      z-index: 6;
    }
    .mf-leader {
      position: absolute;
      top: 0;
      left: 0;
      height: 0;
      border-top: 1px solid var(--mf-state, var(--theme-color-primary));
      transform-origin: 0 0;
      opacity: 0.55;
      pointer-events: none;
      z-index: 5;
      transition:
        border-top-width 0.1s ease,
        opacity 0.1s ease;
    }
    .mf-leader--hover {
      border-top-width: 3px;
      opacity: 1;
      z-index: 8;
    }
    .mf-label {
      position: absolute;
      top: 0;
      left: 0;
      box-sizing: border-box;
      /* A bubble sized by hand sets its own width and height (label-manager.ts); its text keeps its size. */
      width: var(--mf-bubble-w, 13.194em);
      height: var(--mf-bubble-h, auto);
      pointer-events: auto;
      cursor: pointer;
      z-index: 7;
      background: color-mix(in srgb, var(--theme-color-1) 86%, transparent);
      border: 1px solid var(--mf-state, var(--theme-color-primary));
      border-left: 3px solid var(--mf-state, var(--theme-color-primary));
      border-radius: var(--theme-default-border-radius);
      padding: 0.625em 0.764em;
      /* One third larger than the first 0.72rem (#59), the same for every bubble: resizing a bubble
       * changes its box, never its text. */
      font-size: 0.96rem;
      line-height: 1.35;
      overflow: hidden;
      color: var(--theme-color-std-text);
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
      display: flex;
      flex-direction: column;
      gap: 0.417em;
    }
    .mf-label__name {
      flex-shrink: 0;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mf-label__lines {
      display: flex;
      flex-direction: column;
      /* A bubble lower than its lines hides the last ones whole, never squashed nor cut in half (#371): a line that
       * does not fit wraps into a next column, pushed out of sight by a column gap as wide as the bubble. */
      flex-wrap: wrap;
      align-items: flex-start;
      row-gap: 0.417em;
      column-gap: 100%;
      width: 100%;
      min-height: 0;
      overflow: hidden;
    }
    .mf-label__lines > * {
      flex-shrink: 0;
      max-width: 100%;
    }
    .mf-label__badge:not(:empty) {
      align-self: flex-start;
      padding: 0.139em 0.625em;
      border-radius: 0.972em;
      font-size: 0.944em;
      font-weight: 600;
      color: var(--mf-state, var(--theme-color-primary));
      border: 1px solid var(--mf-state, var(--theme-color-primary));
      background: color-mix(in srgb, var(--mf-state) 16%, transparent);
    }
    .mf-label__to-place {
      align-self: flex-start;
      padding: 0.139em 0.625em;
      border-radius: 0.417em;
      font-size: 0.944em;
      font-weight: 700;
      color: var(--theme-color-std-text);
      border: 1px dashed var(--theme-color-warning);
      background: color-mix(in srgb, var(--theme-color-warning) 22%, transparent);
    }
    .mf-dot--to-place {
      outline: 2px dashed var(--theme-color-warning);
      outline-offset: 2px;
    }
    .mf-label__cause:not(:empty) {
      font-size: 0.917em;
      font-weight: 600;
      color: var(--mf-state, var(--theme-color-std-text));
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mf-label__kpi-line {
      color: var(--theme-color-soft-text);
      font-variant-numeric: tabular-nums;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mf-label__trs:not(:empty) {
      align-self: flex-start;
      padding: 0.139em 0.625em;
      border-radius: 0.417em;
      font-size: 1em;
      font-weight: 700;
      letter-spacing: 0.02em;
      color: var(--theme-color-std-text);
      background: color-mix(in srgb, var(--mf-trs, var(--theme-color-primary)) 22%, transparent);
      border: 1px solid var(--mf-trs, var(--theme-color-primary));
    }
    .mf-label__prod-line {
      align-self: stretch;
      padding: 0.278em 0.556em;
      border-left: 2px solid var(--theme-color-primary);
      border-radius: 0.278em;
      background: color-mix(in srgb, var(--theme-color-primary) 14%, transparent);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mf-label--dot {
      width: 0.7rem;
      height: 0.7rem;
      padding: 0;
      gap: 0;
      border-radius: 50%;
      background: var(--mf-state, var(--theme-color-primary));
      border: none;
    }
    .mf-label--dot .mf-label__name,
    .mf-label--dot .mf-label__badge,
    .mf-label--dot .mf-label__trs,
    .mf-label--dot .mf-label__cause,
    .mf-label--dot .mf-label__prod,
    .mf-label--dot .mf-label__kpi {
      display: none;
    }
  `;
}
