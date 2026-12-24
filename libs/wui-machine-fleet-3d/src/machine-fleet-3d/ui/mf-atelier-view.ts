// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * 3D view of a single atelier: the Three.js scene plus the integrated config UI
 * (edit panel, per-machine dialog with DP bindings, state-mapping dialog,
 * right drawer, detail card) and live datapoint binding.
 *
 * Two modes: the view is looked at (filters, display toggles, saved views, detail card), or edited — the « Edit »
 * button reserves the atelier (edit lock, #402) and lays the tools and the panel (mf-edit-panel.ts) over the scene.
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
  confirmDeleteMachineMsg,
  confirmDeleteSymbolsMsg,
  confirmDeleteViewMsg,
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
import { ClickSelect } from '../click-select.js';
import { BUILDING_KIT_BASE } from '../scene/building-kit.js';
import { SceneController, type LayoutState } from '../scene/scene-controller.js';
import type { EditTool, SymbolMoves } from '../scene/layout-tool.js';
import type { ZoneStats } from '../scene/zone-labels.js';
import { EditHistory, fromHistoryStep, historyStep } from '../layout/edit-history.js';
import { newSymbol } from '../layout/footprint.js';
import { gridStepOf, layoutGrid, overlapping, type LayoutGrid } from '../layout/geometry.js';
import {
  aligned,
  arranged,
  duplicated,
  nudged,
  patched,
  placed,
  standardised,
  turned,
  type Floor,
  type SymbolPatches
} from '../layout/layout-actions.js';
import { ZONE_COLORS, markerZone, movedZone, withoutMarker, zoneFits, type ZoneBox } from '../layout/zone-edit.js';
import { ZONE_DIMENSION, atelierZones, withZone, zoneOf } from '@visuelconcept-winccoa/wui-fleet-core/zones.js';
import type { OtherSymbol, SymbolImport } from './mf-symbol-wizard.js';
import { applyImport } from '../symbol-import.js';
import {
  loadDefaultPage,
  loadEditPanel,
  loadUserViews,
  parseViewDisplay,
  saveDefaultPage,
  saveEditPanel,
  saveUserViews,
  type EditPanelPrefs,
  type UserAtelierViews
} from '@visuelconcept-winccoa/wui-fleet-core/user-views.js';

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
  fleetStats,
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
  type ModelAnimations,
  type StateAnimation,
  type StateMapping,
  type StopCause,
  type StopCauseCatalog,
  type TrsThresholds,
  type Viewpoint,
  type Zone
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
  type FilterDimension,
  isFilterActive,
  loadFleetFilter,
  loadStateFilter,
  matchesFilter,
  parseFleetFilter,
  pruneFilter,
  saveFleetFilter,
  saveStateFilter,
  type FleetFilter
} from '@visuelconcept-winccoa/wui-fleet-core/filters.js';
import './mf-ai-prompt.js';
import './mf-edit-panel.js';
import type { EditCommand, ModelAnimationsInfo } from './mf-edit-panel.js';
import type { LayoutAsk } from './mf-layout-panel.js';
import type { ZonesAsk } from './mf-zones-panel.js';
import { chosenAnimations, modelRef, withAnimation } from '../state-animations.js';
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
import './mf-view-tabs.js';
import { viewPresetIcon } from './view-preset-icon.js';
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import type { ViewPreset } from '../scene/orbit-controller.js';
import type { ViewRef, VpScope } from './mf-view-tabs.js';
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
/** A setting being changed (slider, name typed) is shown in the scene at most this often. */
const SCENE_EDIT_MS = 80;
/** What the edit panel takes of its side of the view besides its own width: its tabs and margins (px). */
const EDIT_TABS_PX = 48;
const NOTHING: ReadonlySet<string> = new Set();
/** What an arrow key moves the selection by, Alt held or the grid off (m). */
const FINE_STEP = 0.1;
/** The settings that place a symbol: changed alone, its model is moved, not built again. */
const PLACING = new Set(['x', 'y', 'z', 'rotationY', 'footprint', 'symbolScale', 'toPlace', 'markerId']);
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

/** The symbols without what places them. */
function withoutPlacing(machines: readonly MachineDef[]): MachineDef[] {
  return machines.map((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !PLACING.has(k))) as unknown as MachineDef);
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
  /** Bubbles on hover as the saved view shown has it, over the atelier's own setting (never saved); null = the atelier's. */
  @state() private viewBubblesOnHover: boolean | null = null;
  @state() private mappings: StateMapping[] = [];
  @state() private thresholds: TrsThresholds[] = [];
  @state() private markers: PlacementMarker[] = [];
  /** The atelier's zones, the step of its grid, and the zone selected in edit mode. */
  @state() private zones: Zone[] = [];
  @state() private gridStep = 1;
  @state() private zoneId: string | null = null;
  /** The edit tool, and whether it sets on the grid. */
  @state() private tool: EditTool = 'select';
  @state() private snap = true;
  /** The symbols selected together in edit mode: `selectedId` among them, or none. */
  @state() private selection: ReadonlySet<string> = NOTHING;
  /** Why the last gesture was refused; gone with the next one. */
  @state() private layoutNotice = '';
  /** The changes of this edit session, to undo them. */
  private readonly history = new EditHistory();
  @state() private canUndo = false;
  @state() private canRedo = false;
  /** The camera before the plan the layout and zones tools open. */
  private beforePlan: { pos: [number, number, number]; target: [number, number, number] } | null = null;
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
  /** The clicks on the machines in the scene: select, or let the selected one go. */
  private readonly clickSelect = new ClickSelect((id) => (this.selectedId = id));
  /** Machine whose built-in dashboard overlay is open (null = closed). */
  @state() private dashboardMachineId: string | null = null;
  /** Scene camera mode: 3D (perspective) or 2D (orthographic plan). */
  @state() private cameraMode: '2d' | '3d' = '3d';
  @state() private editing: MachineDef | null = null;
  /** The tab the symbol dialog opens on. */
  private editingTab = 0;
  /** The symbols whose deletion, asked in the edit mode, is to be confirmed. */
  @state() private deleting: MachineDef[] = [];
  /** What the GLB models play in each state. */
  @state() private modelAnimations: ModelAnimations = {};
  /** The animations of the selected symbol's model (edit mode), once read. */
  @state() private modelClips: { ref: string; clips?: string[] } | null = null;
  /** The animation being tried out on a machine, by the state it is for. */
  @state() private trying: { id: string; state: string } | null = null;
  /** The edit panel as the user left it (their settings). */
  @state() private editPanel: EditPanelPrefs = loadEditPanel();
  /** Settings changed in the panel, not shown in the scene yet: what to rebuild, by key. */
  private readonly sceneEdits = new Map<string, () => void>();
  private sceneEditTimer = 0;
  /** The "add a symbol" wizard (#67), and the other ateliers' symbols it offers. */
  @state() private wizardOpen = false;
  @state() private otherSymbols: OtherSymbol[] = [];
  /** The atelier's opening view dialog (#70). */
  @state() private openingOpen = false;
  /** Frame the opening view again on a resize while the camera is untouched (#72). */
  private readonly reframe = new OpeningReframe();
  private reframeFrame = 0;
  @state() private mappingOpen = false;
  @state() private atelierName = '';
  @state() private confirmDeleteOpen = false;
  @state() private viewpoints: Viewpoint[] = [];
  @state() private defaultViewpointId = '';
  /** The user's own viewpoints of this atelier and their default (their user settings, #60). */
  @state() private myViews: UserAtelierViews = { viewpoints: [] };
  /** The user's own default page is this atelier. */
  @state() private myLanding = false;
  /** The welcome-atelier options; in a display-only view without its navigation, the saved views. */
  @state() private viewpointsOpen = false;
  /** The saved view selected last: its menu is offered. */
  @state() private selectedVp: ViewRef | null = null;
  /** The saved view whose deletion is to be confirmed. */
  @state() private deletingVp: ViewRef | null = null;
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
  /** Someone else edits the atelier (#402): edit mode is theirs. */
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
    // On the window: after a click on the floor, nothing has the focus.
    window.addEventListener('keydown', this.onEditKey, { capture: true });
    // Connected again after a disconnect (moved in the DOM): rebuild what disconnect released.
    if (this.sceneBuilt && !this.scene) this.setupScene();
    this.settingsSub = settingsCache.watch(['fleet-filter', 'fleet-ateliers', 'fleet-views'], () => this.restoreSettings());
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this.onEditKey, { capture: true });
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
    this.editPanel = loadEditPanel();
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
          <div class="viewport ${this.inEdit ? `viewport--edit viewport--${this.tool}` : ''}">
            <canvas></canvas>
            <div class="overlay-layer"></div>
            ${this.renderLanding()} ${this.renderDetail()}
            ${this.hideNav ? nothing : this.renderNav()} ${this.renderViewBar()} ${this.renderEditTools()}
          </div>
          ${this.renderPanel()}
        </div>
        ${this.renderDialogs()}
      </div>
    `;
  }

  protected override willUpdate(changed: PropertyValues): void {
    // Edit grant revoked live (role assignment / canPublish) → drop out of edit mode.
    if ((changed.has('canEdit') || changed.has('displayOnly')) && !this.editable && this.editMode) this.stopEditing();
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
      this.modelAnimations = structuredClone(this.atelier.modelAnimations ?? {});
      this.markers = structuredClone(this.atelier.markers ?? []);
      this.zones = structuredClone(atelierZones(this.atelier));
      this.gridStep = gridStepOf(this.atelier.gridStep);
      this.viewpoints = structuredClone(this.atelier.viewpoints ?? []);
      this.defaultViewpointId = this.atelier.defaultViewpointId ?? '';
      this.myViews = loadUserViews(this.atelier.id);
      this.myLanding = loadDefaultPage() === this.atelier.id;
        this.userDisplay = loadDisplayPrefs(this.atelier.id);
      if (!this.displayOnly) this.panelOpen = loadViewPrefs(this.atelier.id).panel ?? this.panelOpen;
      this.baseRevision = this.atelier.revision ?? 0;
    }
    if (changed.has('selectedId')) {
      if (this.selectedId === null) this.selection = NOTHING;
      else if (!this.selection.has(this.selectedId)) this.selection = new Set([this.selectedId]);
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
    this.scene?.setLayout(this.layoutState());
    if (changed.has('machines') || changed.has('zones') || changed.has('mappings')) this.showZoneStats();
    if (changed.has('filter') || changed.has('stateFilter') || changed.has('machines') || changed.has('zones')) {
      const out = this.filteredOutIds();
      this.scene?.setFilteredOut(out);
      // The card of a machine the filter leaves out closes with it.
      if (this.selectedId && out.has(this.selectedId)) this.selectedId = null;
    }
    if (['userDisplay', 'viewBubblesOnHover', 'tool', 'editMode'].some((k) => changed.has(k))) this.applyDisplay();
    // The machine of the detail card is outlined in the scene (null: the card is closed).
    this.scene?.setSelected(this.selectedId);
    if (this.trying && (!this.inEdit || this.trying.id !== this.selectedId)) this.tryAnimation(null);
    this.readModelClips();
  }

  /** The animations of the selected symbol's model, for the edit panel. */
  private readModelClips(): void {
    const machine = this.inEdit ? this.machines.find((m) => m.id === this.selectedId) : undefined;
    const ref = machine && modelRef(machine);
    if (ref === this.modelClips?.ref) return;
    this.modelClips = ref ? { ref } : null;
    if (!ref) return;
    void this.scene?.animationsOf(ref)?.then((clips) => {
      if (this.modelClips?.ref === ref) this.modelClips = { ref, clips };
    });
  }

  /** The panel's table of animations by state; none without a GLB model. */
  private animationsInfo(): ModelAnimationsInfo | undefined {
    const machine = this.machines.find((m) => m.id === this.selectedId);
    const model = this.modelClips;
    if (!machine || !model?.clips) return undefined;
    const mapping = this.mappingFor(machine);
    const offline = { key: 'disconnected', label: DISCONNECTED_LABEL, color: stateColor(mapping, 'disconnected') };
    return {
      clips: model.clips,
      states: [...mappingStates(mapping), offline],
      chosen: chosenAnimations(this.modelAnimations, model.ref, mapping.id),
      trying: this.trying?.state ?? null
    };
  }

  private onAnimation(state: string, animation: StateAnimation | undefined): void {
    const machine = this.machines.find((m) => m.id === this.selectedId);
    const ref = machine && modelRef(machine);
    if (!this.inEdit || !machine || !ref) return;
    this.tryAnimation(null);
    this.modelAnimations = withAnimation(this.modelAnimations, { ref, mappingId: this.mappingFor(machine).id, state }, animation);
    this.applyStateAnimations();
    this.scheduleSave();
  }

  /** Play the animation of a state on the selected machine, whatever its own state; `null` stops. */
  private tryAnimation(state: string | null): void {
    if (this.trying) this.scene?.tryAnimation(this.trying.id, null);
    this.trying = null;
    const animation = state === null ? undefined : this.animationsInfo()?.chosen[state];
    if (state === null || !animation || !this.selectedId) return;
    this.trying = { id: this.selectedId, state };
    this.scene?.tryAnimation(this.selectedId, animation);
  }

  private applyStateAnimations(): void {
    this.scene?.setStateAnimations((m, state) => {
      const ref = modelRef(m);
      return ref ? chosenAnimations(this.modelAnimations, ref, this.mappingFor(m).id)[state] : undefined;
    });
  }

  /** Edit affordances: the combined grant, never in display-only mode. */
  private get editable(): boolean {
    return this.canEdit && !this.displayOnly;
  }

  /** The atelier is being edited: its lock is held, the tools and the panel are there. */
  private get inEdit(): boolean {
    return this.editMode && this.editable;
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
    scene.setLayoutTheme({
      primary: read('--theme-color-primary'),
      alarm: read('--theme-color-alarm'),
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
    this.scene.setLayoutEvents({
      onPick: (id, add) => this.onPick(id, add),
      onArea: (ids) => this.selectSymbols(ids),
      onMoved: (moves) => this.onSymbolsMoved(moves),
      onZonePick: (id) => this.selectZone(id),
      onZoneDrawn: (box) => this.addZone(box),
      onZoneEdited: (zone, moves) => this.onZoneEdited(zone, moves),
      onZoneRefused: () => (this.layoutNotice = localize(MSG.zones.refused)),
      onZoneOpen: (id) => this.openZone(id)
    });
    this.scene.setOnBubbleEdit((id, patch, personal) => this.onBubbleEdit(id, patch, personal));
    this.scene.setEditMode(this.editMode);
    this.scene.setLayout(this.layoutState());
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
    this.showZoneStats();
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
    clearTimeout(this.sceneEditTimer);
    this.sceneEditTimer = 0;
    this.sceneEdits.clear();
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
    this.clickSelect.cancel();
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
        <ix-typography class="title" format="h3">${this.atelierName || localize(MSG.view.atelier)}</ix-typography>
        ${this.renderStats()}
        <span class="topbar-spacer"></span>
        ${this.renderToolbar()} ${this.renderEditButton()}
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
        ${this.hideNav && this.viewpoints.length > 0
          ? html`<ix-icon-button icon="screenshot" ghost title=${localize(MSG.view.viewpoints)} variant=${this.viewpointsOpen ? 'primary' : 'secondary'} @click=${() => (this.viewpointsOpen = !this.viewpointsOpen)}></ix-icon-button>`
          : nothing}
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
      ${this.zones.length > 0
        ? html`<ix-icon-button icon="zone" ghost title=${localize(MSG.zones.toggle)} variant=${this.shownDisplay.zones ? 'primary' : 'secondary'} @click=${() => this.toggleDisplay('zones')}></ix-icon-button>`
        : nothing}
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
        ${this.renderDisplayToggles()}
        <ix-icon-button icon="screenshot" ghost ?disabled=${this.inEdit} title=${localize(MSG.view.landing)} variant=${this.viewpointsOpen ? 'primary' : 'secondary'} @click=${() => (this.viewpointsOpen = !this.viewpointsOpen)}></ix-icon-button>
        ${this.editable
          ? nothing
          : html`<ix-icon-button icon="upload" ghost title=${localize(MSG.view.exportAtelier)} @click=${this.exportAtelier}></ix-icon-button>`}
        <ix-icon-button icon="app-menu" ghost title=${localize(MSG.view.machines)} variant=${this.panelOpen ? 'primary' : 'secondary'} @click=${() => this.togglePanel()}></ix-icon-button>
        ${this.renderFullscreenButton()}
      </div>
    `;
  }

  /** Into the edit mode and, at the same place, out of it. */
  private renderEditButton(): TemplateResult | typeof nothing {
    if (!this.editable) return nothing;
    if (this.editMode) return this.renderDoneButton();
    const holder = this.lockHolder;
    return html`<ix-button
      class="edit-btn"
      icon="pen"
      ?disabled=${holder !== null}
      title=${holder ? lockHolderMsg(holder.user, holder.since) : localize(MSG.edit.startHint)}
      @click=${() => this.startEditing()}
    >${localize(MSG.edit.start)}</ix-button>`;
  }

  private renderDoneButton(): TemplateResult {
    return html`<ix-button class="edit-btn" icon="check" title=${this.editStatus} @click=${() => this.stopEditing()}
      >${localize(MSG.edit.done)}</ix-button
    >`;
  }

  /** What the edit mode means for the user's changes and for the others. */
  private get editStatus(): string {
    const saved = localize(MSG.edit.autoSave);
    return this.editLock?.held ? `${localize(MSG.edit.reserved)} ${saved}` : saved;
  }

  /**
   * Edit mode: a frame around the scene, the tools on one side, the panel on the other. All laid over the scene: its
   * size does not change, and nothing already there moves (the panel is the one that keeps clear of it).
   */
  private renderEditTools(): TemplateResult | typeof nothing {
    if (!this.inEdit) return nothing;
    const side = this.editPanel.side === 'right' ? 'left' : 'right';
    // Where the navigation pad is in that top corner, the tools go to the bottom one.
    const corner = this.hideNav ? '' : (this.building.navCorner ?? DEFAULT_NAV_CORNER);
    const low = corner === `top-${side}`;
    const nav = ['top', 'bottom'].find((edge) => corner === `${edge}-${this.editPanel.side}`);
    const tool = (icon: string, title: MultiLangString, active: boolean, run: () => void, disabled = false): TemplateResult =>
      html`<ix-icon-button ghost icon=${icon} ?disabled=${disabled} title=${localize(title)} aria-label=${localize(title)} variant=${active ? 'primary' : 'secondary'} @click=${run}></ix-icon-button>`;
    const symbol = this.machines.find((m) => m.id === this.selectedId) ?? null;
    const rect = symbol && this.scene?.rectOf(symbol);
    return html`
      <div class="tools tools--${side} ${low ? 'tools--low' : ''}" style="--edit-panel: ${EDIT_TABS_PX + this.editPanel.width}px">
        <div class="palette" role="toolbar" aria-orientation="vertical" aria-label=${localize(MSG.edit.tools)}>
          ${tool('mouse-select', MSG.edit.toolSelect, this.tool === 'select', () => this.useTool('select'))}
          ${tool('grid-pen', MSG.layout.tab, this.tool === 'layout', () => this.useTool('layout'))}
          ${tool('zone', MSG.zones.tab, this.tool === 'zones', () => this.useTool('zones'))}
          ${tool('plus', MSG.configPanel.addMachine, false, () => void this.openWizard())}
          <span class="palette__gap"></span>
          ${tool('undo', MSG.layout.undo, false, () => this.undo(), !this.canUndo)}
          ${tool('redo', MSG.layout.redo, false, () => this.redo(), !this.canRedo)}
        </div>
        <div class="edit-status">
          <span class="edit-badge" role="status" title=${this.editStatus}><ix-icon name="pen" size="16"></ix-icon>${localizeDir(MSG.edit.mode)}</span>
          ${this.hideToolbar ? this.renderDoneButton() : nothing}
          ${this.layoutNotice
            ? html`<span class="tool-hint tool-hint--refused" role="alert">${this.layoutNotice}</span>`
            : html`<span class="tool-hint">${localizeDir({ select: MSG.edit.selectHint, layout: MSG.layout.toolHint, zones: MSG.zones.toolHint }[this.tool])}</span>`}
        </div>
      </div>
      <mf-edit-panel
        class="edit-panel edit-panel--${this.editPanel.side} ${nav ? `edit-panel--nav-${nav}` : ''}"
        .prefs=${this.editPanel}
        .atelierName=${this.atelierName}
        .building=${this.building}
        .machine=${symbol}
        .animations=${this.animationsInfo()}
        .machines=${this.machines}
        .mappings=${this.mappings}
        .glbResources=${this.glbResources}
        .billboardResources=${this.billboardResources}
        .bubblesOnHover=${this.shownDisplay.bubblesOnHover === true}
        .zones=${this.zones}
        .zoneId=${this.zoneId}
        .markers=${this.markers}
        .standardSize=${symbol ? (this.scene?.standardOf(symbol.id) ?? null) : null}
        .size=${rect ? [rect.w, rect.d] : null}
        .gridStep=${this.gridStep}
        .snap=${this.snap}
        .selectedCount=${this.selection.size}
        .overlaps=${this.tool === 'layout' ? this.overlapCount() : 0}
        @wui:panel=${(e: CustomEvent<{ prefs: EditPanelPrefs; done: boolean }>) => this.onPanelTab(e.detail.prefs, e.detail.done)}
        @wui:layout=${(e: CustomEvent<LayoutAsk>) => this.onLayoutAsk(e.detail)}
        @wui:zones=${(e: CustomEvent<ZonesAsk>) => this.onZonesAsk(e.detail)}
        @wui:rename=${(e: CustomEvent<string>) => this.onRename(e.detail)}
        @wui:building=${(e: CustomEvent<Partial<BuildingConfig>>) => this.onBuilding(e.detail)}
        @wui:symbol-patch=${(e: CustomEvent<Partial<MachineDef>>) => this.onSymbolPatch(e.detail)}
        @wui:animation=${(e: CustomEvent<{ state: string; animation?: StateAnimation }>) => this.onAnimation(e.detail.state, e.detail.animation)}
        @wui:try=${(e: CustomEvent<string | null>) => this.tryAnimation(e.detail)}
        @wui:symbol-dialog=${(e: CustomEvent<number>) => this.selectedId && this.onEdit(this.selectedId, e.detail)}
        @wui:command=${(e: CustomEvent<EditCommand>) => this.onEditCommand(e.detail)}
      ></mf-edit-panel>
    `;
  }

  private onEditPanel(prefs: EditPanelPrefs, done: boolean): void {
    this.editPanel = prefs;
    if (done) saveEditPanel(prefs);
  }

  private onEditCommand(command: EditCommand): void {
    switch (command) {
      case 'opening':
        this.openingOpen = true;
        break;
      case 'mappings':
        this.mappingOpen = true;
        break;
      case 'catalog':
        this.resourcesOpen = true;
        break;
      case 'bubbles':
        this.toggleBubblesOnHover();
        break;
      case 'import':
        this.triggerImport();
        break;
      case 'export':
        this.exportAtelier();
        break;
      case 'delete-atelier':
        this.confirmDeleteOpen = true;
        break;
      default:
        this.deleting = this.machines.filter((m) => m.id === this.selectedId);
    }
  }

  // eslint-disable-next-line max-lines-per-function -- compact navigation pad markup
  private renderNav(): TemplateResult {
    const corner = this.building.navCorner ?? DEFAULT_NAV_CORNER;
    return html`
      <div class="nav nav--${corner}">
        <div class="nav-pad">
          ${this.renderPreset('top', MSG.view.presetTop)}
          <ix-icon-button class="pad-up" ghost icon="chevron-up" title=${localize(MSG.view.tiltUp)} @click=${() => this.scene?.orbitBy(0, -TILT_STEP)}></ix-icon-button>
          <ix-icon-button class="pad-left" ghost icon="chevron-left" title=${localize(MSG.view.rotateLeft)} @click=${() => this.scene?.orbitBy(-ORBIT_STEP, 0)}></ix-icon-button>
          <ix-icon-button class="pad-home" ghost icon="home" title=${localize(MSG.view.defaultView)} @click=${() => this.goHomeByUser()}></ix-icon-button>
          <ix-icon-button class="pad-right" ghost icon="chevron-right" title=${localize(MSG.view.rotateRight)} @click=${() => this.scene?.orbitBy(ORBIT_STEP, 0)}></ix-icon-button>
          <ix-icon-button class="pad-down" ghost icon="chevron-down" title=${localize(MSG.view.tiltDown)} @click=${() => this.scene?.orbitBy(0, TILT_STEP)}></ix-icon-button>
          ${this.renderPreset('left', MSG.view.presetLeft)} ${this.renderPreset('right', MSG.view.presetRight)}
          ${this.renderPreset('iso', MSG.view.presetIso)} ${this.renderPreset('front', MSG.view.presetFront)}
        </div>
        <div class="nav-zoom">
          <ix-icon-button ghost icon="zoom-in" title=${localize(MSG.view.zoomIn)} @click=${() => this.scene?.zoomBy(ZOOM_IN)}></ix-icon-button>
          <ix-icon-button ghost icon="zoom-out" title=${localize(MSG.view.zoomOut)} @click=${() => this.scene?.zoomBy(ZOOM_OUT)}></ix-icon-button>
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

  /** A fixed view, on the side of the pad it looks from. */
  private renderPreset(preset: ViewPreset, title: MultiLangString): TemplateResult {
    const text = localize(title);
    return html`<button type="button" class="view-btn view-btn--${preset}" title=${text} aria-label=${text} @click=${() => this.applyPreset(preset)}>
      ${viewPresetIcon(preset)}
    </button>`;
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
  private applyPreset(preset: ViewPreset): void {
    if (this.cameraMode === '2d' && preset !== 'top') this.switchCamera('3d');
    this.scene?.setView(preset);
  }

  /** The filter bar over this atelier's machines (filter pruned to what still exists), plus their state. */
  private renderFilters(): TemplateResult {
    const dims = this.filterDims();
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

  /** The filter dimensions of this atelier: its zones first, then the tags of its machines. */
  private filterDims(): FilterDimension[] {
    const dims = filterDimensions(this.zoned()).map((d) => (d.key === ZONE_DIMENSION ? { ...d, label: localize(MSG.zones.filter) } : d));
    return dims.sort((a, b) => Number(b.key === ZONE_DIMENSION) - Number(a.key === ZONE_DIMENSION));
  }

  /** The machines as the filters see them: with their zone. */
  private zoned(): MachineDef[] {
    return this.zones.length === 0 ? this.machines : this.machines.map((m) => withZone(m, this.zones));
  }

  /** Ids of the machines the filter leaves out (zone and tags, then state). */
  private filteredOutIds(): Set<string> {
    const filter = pruneFilter(this.filter, this.filterDims());
    const byState = this.stateFilter.length > 0;
    if (!isFilterActive(filter) && !byState) return new Set();
    return new Set(
      this.zoned()
        .filter((m) => !matchesFilter(m, filter) || (byState && !this.stateFilter.includes(m.state)))
        .map((m) => m.id)
    );
  }

  /** The saved views, at the bottom of the scene (mf-view-tabs.ts). */
  private renderViewBar(): TemplateResult {
    // Without the navigation, a display-only view still opens them from its toolbar.
    if (this.hideNav && !(this.displayOnly && this.viewpointsOpen)) return html``;
    if (this.displayOnly && this.viewpoints.length === 0) return html``;
    return html`
      <mf-view-tabs
        class="viewbar"
        .publicViews=${this.viewpoints}
        .myViews=${this.displayOnly ? [] : this.myViews.viewpoints}
        .publicDefault=${this.defaultViewpointId}
        .myDefault=${this.myViews.defaultViewpointId ?? ''}
        .selected=${this.selectedVp}
        .canPublic=${this.publicViewsWritable}
        .canMine=${!this.displayOnly}
        @wui:view-select=${(e: CustomEvent<ViewRef>) => this.selectViewpoint(e.detail)}
        @wui:view-save=${(e: CustomEvent<{ scope: VpScope }>) => this.saveViewpoint(e.detail.scope)}
        @wui:view-rename=${(e: CustomEvent<ViewRef & { name: string }>) => this.renameViewpoint(e.detail)}
        @wui:view-default=${(e: CustomEvent<ViewRef>) => this.setDefaultViewpoint(e.detail.id, e.detail.scope)}
        @wui:view-update=${(e: CustomEvent<ViewRef>) => this.updateViewpoint(e.detail.id, e.detail.scope)}
        @wui:view-delete=${(e: CustomEvent<ViewRef>) => (this.deletingVp = e.detail)}
      ></mf-view-tabs>
    `;
  }

  private renderVpDelete(): TemplateResult | typeof nothing {
    const ref = this.deletingVp;
    const vp = ref && this.vpList(ref.scope).find((v) => v.id === ref.id);
    if (!ref || !vp) return nothing;
    return html`<wui-confirm-dialog
      heading=${localize(MSG.view.deleteViewHeading)}
      message=${confirmDeleteViewMsg(vp.name, ref.scope === 'public')}
      @wui:confirm=${() => {
        this.deletingVp = null;
        this.deleteViewpoint(ref.id, ref.scope);
      }}
      @wui:cancel=${() => (this.deletingVp = null)}
    ></wui-confirm-dialog>`;
  }

  /** This atelier as the page opened first: for the user, and for everyone. */
  private renderLanding(): TemplateResult {
    if (!this.viewpointsOpen || this.displayOnly) return html``;
    return html`
      <div class="landing">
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
      </div>
    `;
  }

  private renderPanel(): TemplateResult {
    if (!this.panelOpen) return html``;
    return html`
      <div class="drawer">
        <mf-config-panel
          .machines=${this.machines}
          .states=${atelierStates(this.mappings.length ? this.mappings : DEFAULT_STATE_MAPPINGS)}
          .canEdit=${this.inEdit}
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
    // While the atelier is edited, the selected symbol is in the panel.
    if (!this.selectedId || this.inEdit) return html``;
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
            : html`<ix-icon-button ghost icon=${this.editable ? 'pen' : 'eye'} title=${this.editable ? localize(MSG.view.edit) : localize(MSG.view.viewOnly)} ?disabled=${this.editable && this.lockHolder !== null} @click=${() => (this.editable ? this.startEditing() : this.onEdit(m.id))}></ix-icon-button>`}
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
      ${this.inEdit
        ? html`<input type="file" accept="application/json,.json" class="import-input" @change=${this.onImportFile} />`
        : nothing}
      ${this.deleting.length > 0
        ? html`<wui-confirm-dialog
            heading=${localize(MSG.configPanel.deleteMachineHeading)}
            message=${this.deleting.length === 1 ? confirmDeleteMachineMsg(this.deleting[0].name) : confirmDeleteSymbolsMsg(this.deleting.length)}
            @wui:confirm=${() => {
              this.deleteSymbols(new Set(this.deleting.map((m) => m.id)));
              this.deleting = [];
            }}
            @wui:cancel=${() => (this.deleting = [])}
          ></wui-confirm-dialog>`
        : nothing}
      ${this.openingOpen
        ? html`<mf-opening-dialog
            .opening=${this.atelier.opening ?? {}}
            .moduleView=${this.moduleSettings.openingView}
            .preview=${{ name: this.atelierName || this.atelier.name, length: this.building.length, width: this.building.width, symbols: this.scene?.previewSymbols() ?? [] }}
            .canEdit=${this.inEdit}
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
            .startTab=${this.editingTab}
            .siblings=${this.machines}
            .store=${this.store}
            .mappings=${this.mappings}
            .thresholds=${this.thresholds}
            .glbResources=${this.glbResources}
            .billboardResources=${this.billboardResources}
            .dashboards=${this.dashboards}
            .aliAssets=${this.aliAssets}
            .canEdit=${this.inEdit}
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
            .canEdit=${this.inEdit}
            @wui:apply=${(e: CustomEvent<{ mappings: StateMapping[] }>) => this.onMappings(e.detail.mappings)}
            @wui:close=${() => (this.mappingOpen = false)}
          ></mf-state-mapping-dialog>`
        : ''}
      ${this.thresholdsOpen
        ? html`<mf-trs-thresholds-dialog
            .thresholds=${this.thresholds}
            .canEdit=${this.inEdit}
            @wui:apply=${(e: CustomEvent<{ thresholds: TrsThresholds[] }>) => this.onThresholds(e.detail.thresholds)}
            @wui:close=${() => (this.thresholdsOpen = false)}
          ></mf-trs-thresholds-dialog>`
        : ''}
      ${this.renderVpDelete()}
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
            .canEdit=${this.inEdit}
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
    this.applyStateAnimations();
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
    if (id !== this.selectedId) this.showSymbolTab();
    this.clickSelect.click(id, this.selectedId);
  }

  /** Edit mode: a symbol selected shows its settings. */
  private showSymbolTab(): void {
    // While laying out, the tray and the tools for the selection stay at hand.
    const laying = this.tool === 'layout' && this.editPanel.tab === 'layout';
    if (this.inEdit && !laying && !(this.editPanel.open && this.editPanel.tab === 'symbol')) {
      this.onEditPanel({ ...this.editPanel, open: true, tab: 'symbol' }, true);
    }
  }

  private onFocus(id: string): void {
    this.clickSelect.cancel();
    this.showSymbolTab();
    this.selectedId = id;
    this.scene?.focusMachine(id);
  }

  /** Into the edit mode, once the atelier's lock is taken: the symbols and their bubbles move, the panel sets the rest. */
  private async startEditing(): Promise<void> {
    if (this.inEdit || !this.editable || !(await this.takeLock())) return;
    // The grant may have gone while the lock was asked for.
    if (!this.editable) {
      void this.editLock?.release();
      return;
    }
    this.editMode = true;
    this.history.start(historyStep(this.buildAtelier()));
    this.historyChanged();
    this.viewpointsOpen = false;
    this.scene?.setEditMode(true);
    // The panel as the user left it, on the tab of a tool: that tool.
    const { tab, open } = this.editPanel;
    if (this.selectedId) this.showSymbolTab();
    else if (open && (tab === 'layout' || tab === 'zones')) this.useTool(tab);
  }

  /** Out of the edit mode: what is left to save is saved, then the lock given back for the others. */
  private stopEditing(): void {
    this.flushSave();
    this.leaveEditMode();
    void this.editLock?.release();
  }

  private leaveEditMode(): void {
    this.useTool('select');
    this.editMode = false;
    this.selection = this.selectedId ? new Set([this.selectedId]) : NOTHING;
    this.history.clear();
    this.historyChanged();
    this.scene?.setEditMode(false);
  }

  // ------------------------------------------------------------------ layout: tools, selection, grid

  /** What the scene draws of the layout; the same references as long as nothing of it changed. */
  private layoutState(): LayoutState {
    return {
      tool: this.inEdit ? this.tool : 'select',
      snap: this.snap,
      gridStep: this.gridStep,
      zones: this.zones,
      zonesShown: this.shownDisplay.zones === true,
      zoneId: this.zoneId,
      selection: this.selection
    };
  }

  /** An edit tool; those of the floor are used on the plan, seen from above, and the camera then goes back. */
  private useTool(tool: EditTool): void {
    this.layoutNotice = '';
    if (tool === this.tool) {
      if (tool !== 'select') this.onEditPanel({ ...this.editPanel, open: true, tab: tool }, true);
      return;
    }
    const onPlan = this.tool !== 'select';
    this.tool = tool;
    if (tool !== 'zones') this.zoneId = null;
    if (tool === 'select') {
      // The user back in 3D by themselves keeps their view.
      if (this.beforePlan && this.cameraMode === '2d') {
        this.switchCamera('3d');
        this.scene?.applyView(this.beforePlan.pos, this.beforePlan.target);
        this.scheduleViewSave();
      }
      this.beforePlan = null;
      if (this.editPanel.tab === 'layout' || this.editPanel.tab === 'zones') this.onEditPanel({ ...this.editPanel, tab: 'symbol' }, true);
      return;
    }
    if (!onPlan && this.scene) {
      this.beforePlan = this.cameraMode === '3d' ? this.scene.captureView() : null;
      this.switchCamera('2d');
      this.scene.setCameraMode('2d');
      // The whole floor, whatever was on screen.
      const { length: w, width: d } = this.building;
      this.scene.frameZone({ x: -w / 2, z: -d / 2, w, d }, { ...this.moduleSettings.openingView, mode: 'plan' }, 0);
    }
    this.onEditPanel({ ...this.editPanel, open: true, tab: tool }, true);
  }

  /** The panel's tabs: those of a tool take it. */
  private onPanelTab(prefs: EditPanelPrefs, done: boolean): void {
    const { tab } = prefs;
    const opened = prefs.open && tab !== this.editPanel.tab;
    this.onEditPanel(prefs, done);
    if (opened && (tab === 'layout' || tab === 'zones')) this.useTool(tab);
  }

  /** A symbol clicked in edit mode: alone, or (Ctrl, Shift) with those selected already. */
  private onPick(id: string, add: boolean): void {
    this.layoutNotice = '';
    if (!add) {
      if (this.selection.size > 1) this.selectSymbols([id]);
      else this.onSelect(id);
      return;
    }
    const next = new Set(this.selection);
    if (!next.delete(id)) next.add(id);
    this.selectSymbols([...next], next.has(id) ? id : undefined);
  }

  /** The symbols selected together; the panel shows `first`, else the last one. */
  private selectSymbols(ids: readonly string[], first = ids.at(-1)): void {
    this.clickSelect.cancel();
    this.selection = ids.length > 0 ? new Set(ids) : NOTHING;
    this.selectedId = first ?? null;
    if (ids.length > 0) this.showSymbolTab();
  }

  private get grid(): LayoutGrid {
    return layoutGrid(this.building, this.gridStep);
  }

  /** The sizes of the symbols, which their models give: only the scene has them. */
  private get floor(): Floor {
    return {
      rectOf: (def) => this.scene?.rectOf(def) ?? null,
      positionFor: (def, centre) => this.scene?.positionFor(def, centre) ?? centre
    };
  }

  private overlapCount(): number {
    const shown = this.machines.filter((m) => !m.toPlace && !m.hidden);
    return overlapping(shown.flatMap((m) => {
      const rect = this.scene?.rectOf(m);
      return rect ? [{ id: m.id, rect }] : [];
    })).size;
  }

  /** Changes of place and size, shown at once and saved. */
  private patchSymbols(patches: SymbolPatches): void {
    if (!this.inEdit || patches.size === 0) return;
    this.layoutNotice = '';
    this.machines = patched(this.machines, patches);
    this.scene?.syncPlacements(this.machines);
    this.scheduleSave();
  }

  /** Symbols dropped: placed, so their "à placer" mark goes. */
  private onSymbolsMoved(moves: SymbolMoves): void {
    this.commitHistory();
    this.patchSymbols(new Map([...moves].map(([id, at]) => [id, { ...at, toPlace: undefined }])));
    // What was just set down is what the keys and the panel act on.
    if ([...moves.keys()].some((id) => !this.selection.has(id))) this.selectSymbols([...moves.keys()]);
  }

  private onLayoutAsk(ask: LayoutAsk): void {
    // Each action is a step of its own to undo, however quickly they follow each other.
    this.commitHistory();
    // Without a selection, a layout is tidied as a whole.
    const some = this.selection.size > 0 ? this.selection : new Set(this.machines.map((m) => m.id));
    switch (ask.do) {
      case 'step':
        this.gridStep = ask.step;
        this.scheduleSave();
        break;
      case 'snap':
        this.snap = ask.on;
        break;
      case 'take':
        this.useTool('layout');
        this.scene?.setLayout(this.layoutState());
        this.scene?.takeFromTray(ask.id, ask.event);
        break;
      case 'place':
        this.patchSymbols(placed(this.machines, new Set(ask.ids), this.floor, { grid: this.grid, building: this.building }));
        this.selectSymbols(ask.ids);
        break;
      case 'arrange':
        this.patchSymbols(arranged(this.machines, this.selection, this.floor, ask.how));
        break;
      case 'align-grid':
        this.patchSymbols(aligned(this.machines, some, this.floor, this.grid));
        break;
      case 'standard':
        this.patchSymbols(standardised(this.machines, some, this.floor));
        break;
      case 'rotate':
        this.patchSymbols(turned(this.machines, this.selection, this.floor, this.snap ? this.grid : null));
        break;
      case 'duplicate':
        this.duplicateSelection();
        break;
      default:
        this.deleting = this.machines.filter((m) => this.selection.has(m.id));
    }
  }

  private duplicateSelection(): void {
    if (!this.inEdit || this.selection.size === 0) return;
    const copies = duplicated(this.machines, this.selection, this.floor, { grid: this.grid, building: this.building }, Date.now());
    this.machines = [...this.machines, ...copies];
    this.rebuildMachines();
    this.selectSymbols(copies.map((m) => m.id));
  }

  /** The keyboard in edit mode: undo and redo anywhere but in a field, the rest over the scene. */
  private readonly onEditKey = (e: KeyboardEvent): void => {
    if (!this.inEdit || this.editing || this.wizardOpen || this.deleting.length > 0) return;
    const path = e.composedPath();
    if (path.some((el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
    // Nothing focused, or the scene: the keys are for the selection.
    const run = this.editKey(e, path[0] === document.body || path.includes(this.canvasEl));
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  };

  private editKey(e: KeyboardEvent, overScene: boolean): (() => void) | null {
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') return () => (e.shiftKey ? this.redo() : this.undo());
      if (key === 'y') return () => this.redo();
      return key === 'd' && this.selection.size > 0 ? () => this.duplicateSelection() : null;
    }
    if (!overScene) return null;
    if (key === 'delete' && this.zoneId) return () => this.zoneId && this.onZonesAsk({ do: 'delete', id: this.zoneId });
    if (this.selection.size === 0) return null;
    const step = this.snap && !e.altKey ? this.gridStep : FINE_STEP;
    const move = (dx: number, dz: number) => () => this.patchSymbols(nudged(this.machines, this.selection, dx * step, dz * step));
    switch (key) {
      case 'arrowleft':
        return move(-1, 0);
      case 'arrowright':
        return move(1, 0);
      case 'arrowup':
        return move(0, -1);
      case 'arrowdown':
        return move(0, 1);
      case 'r':
        return () => this.onLayoutAsk({ do: 'rotate' });
      case 'delete':
        return () => this.onLayoutAsk({ do: 'delete' });
      case 'escape':
        return () => this.selectSymbols([]);
      default:
        return null;
    }
  }

  // ------------------------------------------------------------------ zones

  /** The states of the machines of each zone, on its name in the scene. */
  private showZoneStats(): void {
    if (!this.scene || this.zones.length === 0) return;
    const states = atelierStates(this.mappings.length ? this.mappings : DEFAULT_STATE_MAPPINGS);
    const byZone = new Map<string, MachineDef[]>(this.zones.map((k) => [k.id, []]));
    for (const m of this.machines) {
      const zone = zoneOf(m, this.zones);
      if (zone) byZone.get(zone.id)?.push(m);
    }
    const stats = new Map<string, ZoneStats>([...byZone].map(([id, machines]) => [id, fleetStats(machines, states)]));
    this.scene.setZoneStats(stats, {
      fault: localize(MSG.view.statFault),
      stop: localize(MSG.view.statStop),
      production: localize(MSG.view.statProduction),
      offline: DISCONNECTED_LABEL
    });
  }

  /** A zone's name clicked outside the edit mode: the zone fills the view. */
  private openZone(id: string): void {
    const zone = this.zones.find((k) => k.id === id);
    if (!zone) return;
    const mode = this.cameraMode === '2d' ? 'plan' : 'tilted';
    this.scene?.frameZone(zone, { ...this.moduleSettings.openingView, mode }, this.atelier.opening?.front ?? 0);
    this.onUserMove();
  }

  private selectZone(id: string | null): void {
    this.layoutNotice = '';
    this.zoneId = id;
    if (id) this.useTool('zones');
  }

  private setZones(zones: Zone[]): void {
    this.layoutNotice = '';
    this.zones = zones;
    this.scheduleSave();
  }

  /** « Zone 3 », in the next colour. */
  private newZone(box: ZoneBox, name?: string): Zone {
    let n = this.zones.length + 1;
    while (this.zones.some((k) => k.name === `${localize(MSG.zones.newName)} ${n}`)) n++;
    return {
      id: `zone-${Date.now()}-${n}`,
      name: uniqueName(name ?? `${localize(MSG.zones.newName)} ${n}`, this.zones),
      color: ZONE_COLORS[this.zones.length % ZONE_COLORS.length],
      x: box.x, z: box.z, w: box.w, d: box.d
    };
  }

  private addZone(box: ZoneBox): void {
    if (!this.inEdit) return;
    this.commitHistory();
    const zone = this.newZone(box);
    this.setZones([...this.zones, zone]);
    this.zoneId = zone.id;
  }

  private onZoneEdited(zone: Zone, moves: SymbolMoves): void {
    if (!this.inEdit) return;
    this.commitHistory();
    this.setZones(this.zones.map((k) => (k.id === zone.id ? zone : k)));
    this.zoneId = zone.id;
    this.patchSymbols(new Map(moves));
  }

  private onZonesAsk(ask: ZonesAsk): void {
    if (!this.inEdit) return;
    if (ask.do !== 'select' && ask.do !== 'patch') this.commitHistory();
    switch (ask.do) {
      case 'select':
        this.selectZone(ask.id);
        break;
      case 'patch':
        this.patchZone(ask.id, ask.patch);
        break;
      case 'delete':
        this.zoneId = null;
        this.setZones(this.zones.filter((k) => k.id !== ask.id));
        break;
      case 'convert':
        this.convertMarkers(ask.markers);
        break;
      default:
        this.dropMarker(ask.id);
        this.scheduleSave();
    }
  }

  /** A zone's settings from the panel; its corner changed, its machines go with it. */
  private patchZone(id: string, patch: Partial<Zone>): void {
    const zone = this.zones.find((k) => k.id === id);
    if (!zone) return;
    const next = movedZone({ ...zone, ...patch }, 0, 0, null);
    if (!zoneFits(next, id, this.zones)) {
      this.layoutNotice = localize(MSG.zones.refused);
      // The field shows the value the zone keeps.
      this.zones = this.zones.map((k) => (k.id === id ? { ...k } : k));
      return;
    }
    const inside = new Set(this.machines.filter((m) => zoneOf(m, this.zones)?.id === id).map((m) => m.id));
    this.setZones(this.zones.map((k) => (k.id === id ? next : k)));
    if (next.x !== zone.x || next.z !== zone.z) this.patchSymbols(nudged(this.machines, inside, next.x - zone.x, next.z - zone.z));
  }

  /** Placement markers made zones around the machines placed from them; those with no room stay, and it is said. */
  private convertMarkers(ids: readonly string[]): void {
    let refused = false;
    for (const id of ids) {
      const marker = this.markers.find((k) => k.id === id);
      if (!marker) continue;
      const rects = this.machines.filter((m) => m.markerId === id).flatMap((m) => this.scene?.rectOf(m) ?? []);
      const box = [true, false].map((margin) => markerZone(marker, rects, this.grid, margin)).find((b) => zoneFits(b, null, this.zones));
      if (!box) {
        refused = true;
        continue;
      }
      this.zones = [...this.zones, this.newZone(box, marker.label)];
      this.dropMarker(id);
    }
    this.scheduleSave();
    this.layoutNotice = refused ? localize(MSG.zones.markerRefused) : '';
  }

  private dropMarker(id: string): void {
    this.markers = this.markers.filter((k) => k.id !== id);
    this.machines = withoutMarker(this.machines, id);
    this.scene?.setMarkers(this.markers);
  }

  // ------------------------------------------------------------------ undo, redo

  private historyChanged(): void {
    this.canUndo = this.history.canUndo;
    this.canRedo = this.history.canRedo;
  }

  /** What changed since the last step is one of its own, even when not saved yet. */
  private commitHistory(): void {
    if (!this.inEdit) return;
    this.history.commit(historyStep(this.buildAtelier()));
    this.historyChanged();
  }

  private undo(): void {
    this.commitHistory();
    this.showStep(this.history.undo());
  }

  private redo(): void {
    this.commitHistory();
    this.showStep(this.history.redo());
  }

  /** The atelier of a step of the history, shown and saved. */
  private showStep(step: string | null): void {
    this.historyChanged();
    if (step === null || !this.inEdit) return;
    this.layoutNotice = '';
    const before = { building: JSON.stringify(this.building), machines: this.machines };
    const doc = fromHistoryStep(step, this.machines);
    const opening = JSON.stringify(doc.opening);
    if (opening !== JSON.stringify(this.atelier.opening)) this.atelier = { ...this.atelier, opening: doc.opening };
    this.atelierName = doc.name ?? this.atelierName;
    this.building = doc.building ?? this.building;
    this.display = doc.display ?? this.display;
    this.mappings = doc.mappings ?? [];
    this.thresholds = doc.trsThresholds ?? [];
    this.modelAnimations = doc.modelAnimations ?? {};
    this.markers = doc.markers ?? [];
    this.zones = doc.zones ?? [];
    this.gridStep = gridStepOf(doc.gridStep);
    this.viewpoints = doc.viewpoints ?? [];
    this.defaultViewpointId = doc.defaultViewpointId ?? '';
    if (JSON.stringify(this.building) !== before.building) this.scene?.setBuilding(this.building);
    this.scene?.setMarkers(this.markers);
    this.applyDisplay();
    this.applyStateColors();
    this.showStepMachines(before.machines, doc.machines ?? []);
    if (this.selectedId && !this.machines.some((m) => m.id === this.selectedId)) this.selectedId = null;
    if ([...this.selection].some((id) => !this.machines.some((m) => m.id === id))) this.selection = this.selectedId ? new Set([this.selectedId]) : NOTHING;
    if (!this.zones.some((k) => k.id === this.zoneId)) this.zoneId = null;
    this.scheduleSave();
  }

  /** The symbols of a step: only moved, turned or resized, they are set again without being rebuilt. */
  private showStepMachines(before: readonly MachineDef[], after: MachineDef[]): void {
    const onlyPlaced = historyStep({ ...this.atelier, machines: withoutPlacing(before) }) === historyStep({ ...this.atelier, machines: withoutPlacing(after) });
    if (!onlyPlaced) {
      this.machines = after;
      this.rebuildMachines();
      return;
    }
    const places = new Map(after.map((m) => [m.id, Object.fromEntries([...PLACING].map((k) => [k, (m as unknown as Record<string, unknown>)[k]]))]));
    this.machines = patched(before, places);
    this.scene?.syncPlacements(this.machines);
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
      this.leaveEditMode();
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

  /** Edit mode about to come on: the atelier's edit lock, unless someone else holds it. */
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

  /** The display toggles shown: the atelier's, with the viewer's own (and the saved view's) over them. */
  private get shownDisplay(): DisplayConfig {
    return {
      ...this.display,
      ...this.userDisplay,
      zones: (this.userDisplay.zones ?? this.display.zones) !== false,
      bubblesOnHover: this.viewBubblesOnHover ?? this.display.bubblesOnHover === true
    };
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

  /** The building or its sky changed in the panel: shown while it is set, saved with the atelier. */
  private onBuilding(patch: Partial<BuildingConfig>): void {
    if (!this.inEdit) return;
    this.building = { ...this.building, ...patch };
    this.showInScene('building', () => this.scene?.setBuilding(this.building));
    this.scheduleSave();
  }

  /** A setting of the selected symbol changed in the panel: its model and bubble alone are rebuilt. */
  private onSymbolPatch(patch: Partial<MachineDef>): void {
    const id = this.selectedId;
    if (!this.inEdit || !id) return;
    // A place typed is a place given.
    const placing = 'x' in patch || 'z' in patch ? { ...patch, toPlace: undefined } : patch;
    const change = 'footprint' in patch ? { ...placing, symbolScale: undefined } : placing;
    if (Object.keys(change).every((k) => PLACING.has(k))) {
      this.patchSymbols(new Map([[id, change]]));
      return;
    }
    this.machines = this.machines.map((m) => (m.id === id ? { ...m, ...change } : m));
    this.trying = null;
    this.showInScene(`symbol:${id}`, () => {
      const m = this.machines.find((x) => x.id === id);
      if (m) this.scene?.replaceMachine(m);
    });
    this.scheduleSave();
  }

  /** Shown in the scene at the pace of {@link SCENE_EDIT_MS}: a slider tells more values than a scene can rebuild. */
  private showInScene(key: string, show: () => void): void {
    this.sceneEdits.set(key, show);
    if (this.sceneEditTimer) return;
    this.sceneEditTimer = window.setTimeout(() => {
      this.sceneEditTimer = 0;
      const edits = [...this.sceneEdits.values()];
      this.sceneEdits.clear();
      for (const edit of edits) edit();
    }, SCENE_EDIT_MS);
  }

  /** "Add a symbol": the wizard, with the site's machines (#381) and the other ateliers' symbols to copy (#67). */
  private async openWizard(): Promise<void> {
    if (!this.inEdit) return;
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
   * site's machine); of the standard size, "à placer": in the tray of the layout tool, taken from there to the floor.
   */
  private onAddSymbol(source: MachineDef, keepId: boolean): void {
    if (!this.editable) return;
    if (keepId && this.machines.some((m) => m.id === source.id)) return;
    // A symbol's name is unique in its atelier (#276): a taken one gets the first free « (n) ».
    const name = uniqueName(source.name, this.machines);
    const def = newSymbol(source, keepId ? source.id : `machine-${Date.now()}`, name);
    this.machines = [...this.machines, def];
    this.wizardOpen = false;
    this.rebuildMachines();
    this.layOut([def.id]);
  }

  /** The symbols just added, in the tray of the layout tool. */
  private layOut(ids: string[]): void {
    this.useTool('layout');
    this.onEditPanel({ ...this.editPanel, open: true, tab: 'layout' }, true);
    this.selectSymbols(ids);
  }

  /** Symbols imported by the wizard (winccoa-fra-msp-stma#338), added by `applyImport` (symbol-import.ts); one save. */
  private onImportSymbols(imp: SymbolImport): void {
    if (!this.editable) return;
    const known = new Set(this.machines.map((m) => m.id));
    const r = applyImport(this.machines, this.mappings, imp, Date.now());
    if (r.mappingsAdded) {
      this.mappings = r.mappings;
      this.applyStateColors();
    }
    this.machines = r.machines;
    this.wizardOpen = false;
    this.rebuildMachines();
    const added = r.machines.filter((m) => m.toPlace && !known.has(m.id)).map((m) => m.id);
    if (added.length > 0) this.layOut(added);
    else if (r.focus) this.onFocus(r.focus);
  }

  private onEdit(id: string, tab = 0): void {
    if (this.displayOnly) return;
    this.editingTab = tab;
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
    this.deleteSymbols(new Set([id]));
  }

  private deleteSymbols(ids: ReadonlySet<string>): void {
    if (!this.editable) return;
    this.commitHistory();
    this.machines = this.machines.filter((m) => !ids.has(m.id));
    if (this.selectedId && ids.has(this.selectedId)) this.selectedId = null;
    if (this.selection.size > 1) this.selection = this.selectedId ? new Set([this.selectedId]) : NOTHING;
    this.rebuildMachines();
  }

  private onMappings(mappings: StateMapping[]): void {
    this.mappings = mappings;
    this.mappingOpen = false;
    this.applyStateColors();
    this.resubscribeDps();
    this.scheduleSave();
  }

  private onThresholds(thresholds: TrsThresholds[]): void {
    this.thresholds = thresholds;
    this.thresholdsOpen = false;
    this.scheduleSave();
  }

  private applyDisplay(): void {
    const shown = this.shownDisplay;
    // Nothing between the floor and the eye while it is laid out: no roof, and bubbles only under the pointer.
    const onFloor = this.inEdit && this.tool !== 'select';
    this.scene?.setRoofVisible(shown.roof && !onFloor);
    this.scene?.setLabelsEnabled(shown.labels && !onFloor);
    this.scene?.setAlertOnly(shown.alertOnly);
    // The atelier's own setting (#56), unless the saved view shown has its own.
    this.scene?.setBubblesOnHover(shown.bubblesOnHover === true || onFloor);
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
    this.display = { ...this.display, bubblesOnHover: !this.shownDisplay.bubblesOnHover };
    this.viewBubblesOnHover = null;
    this.applyDisplay();
    this.scheduleSave();
  }

  private rebuildMachines(): void {
    this.trying = null;
    this.scene?.setMachines(this.machines);
    this.applyAliRisk();
    this.resubscribeDps();
    this.scheduleSave();
  }

  private back(): void {
    // The last change, made less than the save delay ago, would go with the view.
    this.flushSave();
    this.dispatchEvent(new CustomEvent('wui:back', { bubbles: true, composed: true }));
  }

  private onRename(name: string): void {
    if (!this.inEdit) return;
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

  /** Save the current camera (and its 2D / 3D mode) and filters as a new viewpoint of the scope, selected. */
  private saveViewpoint(scope: VpScope): void {
    if (!this.scene) return;
    const pose = this.scene.captureView();
    const list = this.vpList(scope);
    let n = list.length + 1;
    while (list.some((v) => v.name === `${localize(MSG.view.viewLabel)} ${n}`)) n++;
    const vp: Viewpoint = {
      id: `vp-${Date.now()}`,
      name: `${localize(MSG.view.viewLabel)} ${n}`,
      pos: pose.pos,
      target: pose.target,
      mode: this.cameraMode,
      ...this.currentFilters()
    };
    this.setVps(scope, [...list, vp], this.vpDefaultId(scope));
    this.selectedVp = { id: vp.id, scope };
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
    this.applyViewFilters(vp);
  }

  /** A saved view chosen in the bar. */
  private selectViewpoint({ id, scope }: ViewRef): void {
    const vp = this.vpList(scope).find((v) => v.id === id);
    if (!vp) return;
    this.selectedVp = { id, scope };
    this.applyViewpoint(vp);
  }

  /**
   * The filters and display toggles a view is saved with; of the tag filter, shared by the ateliers, only what this
   * one's machines carry.
   */
  private currentFilters(): Pick<Viewpoint, 'filter' | 'states' | 'display'> {
    return {
      filter: pruneFilter(this.filter, this.filterDims()),
      states: [...this.stateFilter],
      display: parseViewDisplay(this.shownDisplay)
    };
  }

  /** The filters and display toggles saved with a view, for this viewer only; what it was saved without stays as it is. */
  private applyViewFilters(vp: Viewpoint): void {
    if (vp.filter !== undefined) {
      this.filter = parseFleetFilter(vp.filter);
      saveFleetFilter(this.filter);
    }
    if (Array.isArray(vp.states)) {
      // A state the mappings no longer have would hide every machine.
      const known = new Set(this.stateValues().flatMap((s) => s.keys));
      this.stateFilter = vp.states.filter((k) => known.has(k));
      saveStateFilter(this.stateFilter);
    }
    if (vp.display === undefined) return;
    const { bubblesOnHover, ...toggles } = parseViewDisplay(vp.display);
    if (bubblesOnHover !== undefined) this.viewBubblesOnHover = bubblesOnHover;
    this.userDisplay = { ...this.userDisplay, ...toggles };
    saveDisplayPrefs(this.atelier.id, this.userDisplay);
  }

  /** Overwrite a saved viewpoint's pose (and mode) and filters with the current ones. */
  private updateViewpoint(id: string, scope: VpScope): void {
    if (!this.scene) return;
    const pose = this.scene.captureView();
    const list = this.vpList(scope).map((v) =>
      v.id === id ? { ...v, pos: pose.pos, target: pose.target, mode: this.cameraMode, ...this.currentFilters() } : v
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
      this.selectedVp = vp ? { id: vp.id, scope: mine && vp.id === mine ? 'mine' : 'public' } : null;
      if (vp) this.applyViewpoint(vp);
      this.reframe.viewpointApplied();
      return;
    }
    this.selectedVp = null;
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
    if (this.selectedVp?.id === id && this.selectedVp.scope === scope) this.selectedVp = null;
  }

  private renameViewpoint({ id, scope, name }: ViewRef & { name: string }): void {
    this.setVps(scope, this.vpList(scope).map((v) => (v.id === id ? { ...v, name } : v)), this.vpDefaultId(scope));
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
      ...(Object.keys(this.modelAnimations).length > 0 || this.atelier.modelAnimations ? { modelAnimations: this.modelAnimations } : {}),
      ...(this.markers.length > 0 || this.atelier.markers ? { markers: this.markers } : {}),
      ...(this.zones.length > 0 || this.atelier.zones ? { zones: this.zones } : {}),
      ...(this.gridStep !== 1 || this.atelier.gridStep ? { gridStep: this.gridStep } : {}),
      viewpoints: this.viewpoints,
      defaultViewpointId: this.defaultViewpointId || undefined
    };
  }

  private scheduleSave(): void {
    // Display only: the view never writes the atelier (its display toggles stay local).
    if (this.displayOnly) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.saveNow(), SAVE_DEBOUNCE_MS);
  }

  /** A save still waiting for its delay, made at once. */
  private flushSave(): void {
    if (this.saveTimer) this.saveNow();
  }

  private saveNow(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    this.commitHistory();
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
    this.dispatchEvent(new CustomEvent('wui:save', { detail: atelier, bubbles: true, composed: true }));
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
    if (imported.modelAnimations) this.modelAnimations = imported.modelAnimations;
    if (Array.isArray(imported.viewpoints)) this.viewpoints = imported.viewpoints;
    this.defaultViewpointId = imported.defaultViewpointId ?? '';
    if (Array.isArray(imported.machines)) this.machines = imported.machines;
    if (Array.isArray(imported.markers)) this.markers = imported.markers;
    // The machines are the file's: so are the zones they stand in, none included.
    if (Array.isArray(imported.machines) || imported.zones) this.zones = atelierZones(imported);
    if (imported.gridStep) this.gridStep = gridStepOf(imported.gridStep);
    this.zoneId = null;
    this.scene?.setBuilding(this.building);
    this.scene?.setMarkers(this.markers);
    this.applyDisplay();
    this.applyStateColors();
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
    .edit-btn {
      flex-shrink: 0;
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
    .viewport--edit::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 6;
      border: 2px solid var(--theme-color-primary);
      border-radius: inherit;
      pointer-events: none;
    }
    /* Above the saved views; and above or below the navigation where it is on the same side. */
    .edit-panel {
      position: absolute;
      top: 0.75rem;
      bottom: 4.25rem;
      z-index: 9;
      max-width: calc(100% - 5rem);
    }
    .edit-panel--nav-bottom {
      bottom: 16rem;
    }
    .edit-panel--nav-top {
      top: 16rem;
    }
    .edit-panel--right {
      right: 0.75rem;
    }
    .edit-panel--left {
      left: 0.75rem;
    }
    .tools {
      position: absolute;
      top: 0.75rem;
      z-index: 8;
      display: flex;
      align-items: flex-start;
      gap: 0.5rem;
      max-width: calc(100% - var(--edit-panel) - 2.5rem);
      pointer-events: none;
    }
    .tools--left {
      left: 0.75rem;
    }
    .tools--right {
      right: 0.75rem;
      flex-direction: row-reverse;
    }
    .tools--low {
      top: auto;
      bottom: 0.75rem;
      align-items: flex-end;
    }
    .palette {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding: 0.25rem;
      pointer-events: auto;
      background: var(--theme-color-2);
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: var(--theme-default-border-radius);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
    }
    .palette__gap {
      margin: 0.15rem 0.25rem;
      border-top: 1px solid var(--theme-color-soft-bdr);
    }
    .edit-status {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .edit-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.25rem 0.5rem;
      font-weight: 600;
      white-space: nowrap;
      pointer-events: auto;
      color: var(--theme-color-primary--contrast);
      background: var(--theme-color-primary);
      border-radius: var(--theme-default-border-radius);
    }
    .tool-hint {
      padding: 0.25rem 0.5rem;
      color: var(--theme-color-soft-text);
      background: color-mix(in srgb, var(--theme-color-1) 75%, transparent);
      border-radius: var(--theme-default-border-radius);
    }
    .tool-hint--refused {
      color: var(--theme-color-warning--contrast);
      background: var(--theme-color-warning);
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
      width: max-content;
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
    /* The arrows around the home button, and around them the fixed views, each on the side it looks from. */
    .nav-pad {
      display: grid;
      grid-template-areas:
        '. . top . .'
        '. . up . .'
        'viewleft left home right viewright'
        '. iso down . .'
        '. . front . .';
      gap: 0.1rem;
      justify-items: center;
      align-items: center;
    }
    .pad-up {
      grid-area: up;
    }
    .pad-down {
      grid-area: down;
    }
    .pad-left {
      grid-area: left;
    }
    .pad-right {
      grid-area: right;
    }
    .pad-home {
      grid-area: home;
    }
    .view-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 1.75rem;
      height: 1.75rem;
      padding: 0;
      border: none;
      border-radius: var(--theme-default-border-radius);
      background: var(--theme-color-primary);
      color: var(--theme-color-primary--contrast);
      cursor: pointer;
    }
    .view-btn:hover {
      background: var(--theme-color-primary--hover);
    }
    .view-btn:focus-visible {
      outline: 1px solid var(--theme-color-focus-bdr);
      outline-offset: 1px;
    }
    .view-btn--top {
      grid-area: top;
    }
    .view-btn--front {
      grid-area: front;
    }
    .view-btn--left {
      grid-area: viewleft;
    }
    .view-btn--right {
      grid-area: viewright;
    }
    .view-btn--iso {
      grid-area: iso;
    }
    .nav-zoom {
      display: flex;
      gap: 0.25rem;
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
    .mf-dot {
      /* The fingers drag a bubble or a dot, never the page under it (#399). */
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
    .mf-pin {
      position: absolute;
      top: 0;
      left: 0;
      display: flex;
      align-items: flex-end;
      gap: 0.2rem;
      /* The icon's tip on the anchor: shifted up by its height, left by half its width. */
      margin: -2rem 0 0 -1rem;
      pointer-events: none;
      z-index: 7;
      user-select: none;
    }
    /* The name of a zone and the states of its machines, on its front edge. */
    .mf-zone {
      position: absolute;
      top: 0;
      left: 0;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      max-width: 16rem;
      padding: 0.1rem 0.5rem;
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      white-space: nowrap;
      pointer-events: auto;
      cursor: pointer;
      color: var(--theme-color-std-text);
      background: color-mix(in srgb, var(--theme-color-1) 88%, transparent);
      border: 1px solid var(--zone);
      border-left-width: 4px;
      border-radius: var(--theme-default-border-radius);
      z-index: 5;
    }
    .mf-zone:focus-visible {
      outline: 1px solid var(--theme-color-focus-bdr);
      outline-offset: 1px;
    }
    .mf-zone__name {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mf-zone__stats {
      display: inline-flex;
      gap: 0.4rem;
    }
    .mf-zone__count {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
    }
    .mf-zone__count::before {
      content: '';
      width: 0.55rem;
      height: 0.55rem;
      border-radius: 50%;
      background: var(--c);
    }
    .mf-zone__count--fault {
      --c: var(--theme-color-alarm);
    }
    .mf-zone__count--stop {
      --c: var(--theme-color-warning);
    }
    .mf-zone__count--production {
      --c: var(--theme-color-success);
    }
    .mf-zone__count--offline {
      --c: var(--theme-color-neutral);
    }
    /* The tools of the floor take the pointer through what floats over it. */
    .viewport--layout .mf-label,
    .viewport--zones .mf-label,
    .viewport--layout .mf-dot,
    .viewport--zones .mf-dot {
      pointer-events: none !important;
    }
    /* While symbols are laid out, the names of the zones are only read. */
    .viewport--layout .mf-zone {
      pointer-events: none;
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
    .landing {
      position: absolute;
      top: 0.5rem;
      left: 0.5rem;
      z-index: 9;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      max-width: 70%;
      background: var(--theme-color-2);
      border: 1px solid var(--theme-color-soft-bdr);
      border-radius: var(--theme-default-border-radius);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      padding: 0.5rem;
      font-size: 0.85rem;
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
