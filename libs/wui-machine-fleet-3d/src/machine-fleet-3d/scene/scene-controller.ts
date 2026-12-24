// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Scene engine: owns the Three.js renderer/scene/camera/lights, builds the
 * building and machines, drives the orbit camera, the HTML labels, and the
 * proximity-assigned accent-light pool. The Lit page is a thin driver over this.
 *
 * Ported from the prototype's scene setup, `updateAccentLights`, `addMachine`
 * and `tick`, scoped to a single instance (no module-level globals).
 *
 * Rendering on demand: a frame is drawn only when something changed — the camera (orbit, glide,
 * 2D), the canvas size, a pointer or the wheel over the view, a call of this API (filters, edit…),
 * live values (at most LIVE_FPS times a second) — and at most ANIM_FPS times a second while a GLB
 * machine in view plays its run animation. An idle view draws nothing. The sun's shadow map is
 * framed on the building and its machines, and drawn again only when the scene or the building
 * fade changed — not for the animations. A frame that only advances the animations leaves the
 * tags where they are. The machines' matrices are composed once, where they are placed
 * (`render-budget.ts`); only the ANIM_BUDGET nearest machines in view animate.
 */
import {
  Box3,
  BoxGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Fog,
  Frustum,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  type Object3D,
  PCFSoftShadowMap,
  PMREMGenerator,
  Plane,
  OrthographicCamera,
  PerspectiveCamera,
  PointLight,
  Quaternion,
  Ray,
  Raycaster,
  SRGBColorSpace,
  Scene,
  Sphere,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  DEFAULT_BUILDING,
  DEFAULT_STATE_MAPPINGS,
  isFaultState,
  machineMapping,
  machineStateLook,
  type AccentConfig,
  type BuildingConfig,
  type Kpi,
  type FloorMarks,
  type Machine,
  type MachineDef,
  type MachineState,
  type ModelBox,
  type ModelBoxes,
  type StateAnimation,
  type ValueAnimation,
  type StateMapping,
  type Zone
} from '../types.js';
import { modelRef } from '../state-animations.js';
import { clipProgresses } from '../value-animations.js';
import { AmbientOcclusion } from './ambient-occlusion.js';
import { BuildingBuilder } from './building-builder.js';
import { BuildingFade } from './building-fade.js';
import { type BuildingKit, disposeBuildingKit, loadBuildingKit } from './building-kit.js';
import { disposeObject } from './dispose.js';
import { ModelCache, type LoadedModel } from './model-cache.js';
import { ModelInstance } from './model-instance.js';
import { type Candidate, freezeMatrices, nearestFirst } from './render-budget.js';
import { LabelManager } from './label-manager.js';
import { MachineMaterials } from './machine-materials.js';
import { BILLBOARD_CHILD, applyBillboardTexture, buildMachine } from './machine-factory.js';
import { OrbitController, type ViewPreset } from './orbit-controller.js';
import { OUTLINE_LAYER, SelectionOutline } from './selection-outline.js';
import { CloseUp, frontDirection, type CameraPose } from './close-up.js';
import { SkyBackdrop, chosenSky, skyColors, type SkyTokens } from './sky.js';
import { gridStepOf, layoutGrid, overlapping } from '../layout/geometry.js';
import { modelOrigin, modelScale, positionAt, standardFootprint, symbolRect } from '../layout/footprint.js';
import { FOOTPRINT_NODE, boxOf, chosenBounds, type ModelBounds, type ModelBoxSource } from '../layout/model-box.js';
import { LayoutOverlay, type LayoutTokens } from './layout-overlay.js';
import { AlertMarks, type AlertMark } from './alert-marks.js';
import { isMarked, markStarts, type MarkStarts } from '../layout/floor-marks.js';
import { LayoutTool, type EditTool, type FloorPoint, type LaidSymbol, type LayoutEvents } from './layout-tool.js';
import { ZoneLabels, type ZoneStats } from './zone-labels.js';
import {
  floorBox,
  frameOpeningView,
  symbolsBox,
  type FrontSide,
  type OpeningViewSetting
} from '@visuelconcept-winccoa/wui-fleet-core/opening-view.js';

const ACCENT_POOL_SIZE = 6;
const DRAG_THRESHOLD_PX = 5;

/** If the longest GLB dimension exceeds this (metres), assume mm → scale by 0.001. */
const MM_TO_M_THRESHOLD = 100;
const MM_TO_M_SCALE = 0.001;
/** Frame rate of the machines' run animations (a view with nothing moving draws nothing). */
const ANIM_FPS = 30;
/** The machines in view that play their run animation at a frame: the nearest ones; the others hold their pose. */
const ANIM_BUDGET = 100;
/** Live values (state light, tags) are drawn at most this many times a second, however fast they come. */
const LIVE_FPS = 10;
/**
 * Sun direction (from the scene to the sun) and its shadow map: 4096² where the GPU takes 8192² textures
 * (the map is drawn again only when the scene changes: its size costs memory, not frame time), else 2048².
 */
const SUN_DIR = new Vector3(120, 220, 80).normalize();
const SHADOW_MAP_SIZE = 4096;
const SHADOW_MAP_SIZE_SMALL = 2048;
/** The fog's depth beyond where it starts, in orbit distances (camera to target), at least the building's diagonal. */
const FOG_DEPTH = 2;
/** Margin (m) around the building and machines inside the shadow frustum. */
const SHADOW_MARGIN = 6;
/** Seconds after the machines are set during which a mark that appears is not new (the first live values arrive). */
const MARKS_SETTLE_S = 3;

/** What the page tells of the layout: the edit tool and what it works on, the zones, shown or not. */
export interface LayoutState {
  tool: EditTool;
  /** Set on the grid (Alt, held, sets free). */
  snap: boolean;
  gridStep: number;
  zones: readonly Zone[];
  zonesShown: boolean;
  zoneId: string | null;
  /** The selected zone as typed in the panel over another one, not saved: drawn refused instead of the saved one. */
  zoneDraft: Zone | null;
  /** The symbols selected together, the one of the panel included. */
  selection: ReadonlySet<string>;
}

/** The fields of a symbol that place it: changed, the symbol is set again without being rebuilt. */
const PLACEMENT_FIELDS = ['x', 'y', 'z', 'rotationY', 'footprint', 'symbolScale', 'toPlace'] as const;

export class SceneController {
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  /** Orthographic camera for the "2D" (plan) mode; mirrors the orbit pose. */
  private readonly orthoCamera: OrthographicCamera;
  private cameraMode: '3d' | '2d' = '3d';
  private readonly renderer: WebGLRenderer;
  private readonly orbit: OrbitController;
  private readonly labels: LabelManager;
  private readonly materials = new MachineMaterials();
  private readonly fade = new BuildingFade();
  private readonly builder = new BuildingBuilder(this.fade);
  private readonly gltfLoader = new GLTFLoader();
  private readonly models = new ModelCache(this.gltfLoader);
  /** GLB machines' instances (LED, recolour, run animation), by machine id. */
  private readonly instances = new Map<string, ModelInstance>();
  private sun: DirectionalLight | null = null;
  private envMap: Texture | null = null;
  /**
   * The atelier's state mappings: each machine's own gives its LED colour, whether a GLB machine plays its run
   * animation, its floor mark and its tag's colour (machineStateLook).
   */
  private mappings: readonly StateMapping[] = DEFAULT_STATE_MAPPINGS;
  /** The animation the atelier chose for a machine in a state. */
  private stateAnimation: (machine: MachineDef, state: string) => StateAnimation | undefined = () => undefined;
  /** The animations of a GLB machine's model that follow a value (`Atelier.valueAnimations`), by name. */
  private valueAnimation: (machine: MachineDef) => Record<string, ValueAnimation> = () => ({});
  /**
   * On-demand rendering: a frame is due, the shadow map is due, the tags and lights are due (not for an
   * animation step), live values arrived and when they were last drawn, the last animation step, the last camera pose.
   */
  private dirty = true;
  private shadowsDirty = true;
  private layoutDirty = true;
  private liveDirty = false;
  private lastLive = 0;
  private lastAnim = 0;
  private poseSignature = '';
  private readonly frustum = new Frustum();
  private readonly viewProjection = new Matrix4();
  private readonly sphere = new Sphere();
  private readonly target = new Vector3();
  private readonly accentPool: PointLight[] = [];
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly billboardQuat = new Quaternion();
  /** The selected machine (its detail card is open), outlined over the frame. */
  private selectedId: string | null = null;
  private readonly outline = new SelectionOutline();
  /** Ambient occlusion of the 3D view (null: off, or the GPU cannot draw into half-float targets). */
  private ao: AmbientOcclusion | null = null;
  /** The double click on a machine: close to it, then back. */
  private readonly closeUp = new CloseUp();
  /** The sky gradient behind the view, in the theme's colours ({@link setSkyTheme}). */
  private readonly sky = new SkyBackdrop();
  /** The theme's tokens, for an atelier whose sky follows the theme; null until the page gives them. */
  private skyTokens: SkyTokens | null = null;

  private buildingGroup: Group | null = null;
  private roofGroup: Group | null = null;
  private machinesGroup = new Group();
  /** The box of each symbol's model that counts, as built, neither scaled nor turned (model-box.ts), by machine id. */
  private readonly natives = new Map<string, ModelBounds>();
  /** What each symbol's model measures by itself — its `mf-footprint`, its whole — and the GLB it is (`ref`), by machine id. */
  private readonly built = new Map<string, { model: ModelBounds; glb: ModelBounds | null; ref?: string }>();
  /** The atelier's boxes of its GLB models, by model reference. */
  private modelBoxes: ModelBoxes = {};
  /** The box of the symbol selected in edit mode: what of its model is clicked and laid out. */
  private readonly boxLines = new LineSegments(
    new EdgesGeometry(new BoxGeometry(1, 1, 1)),
    new LineBasicMaterial({ transparent: true, opacity: 0.9, depthTest: false })
  );
  /** The machines in alert marked on the floor (alert-marks.ts), which ones (`floorMarks`), and since when each mark is shown. */
  private readonly marks = new AlertMarks();
  private floorMarks: FloorMarks | undefined;
  private markStarts: MarkStarts = new Map();
  private marksDirty = true;
  /** When the machines were set (seconds): the marks that appear in the next moments are not new, the view just opened. */
  private marksFrom = 0;
  private readonly pickBox = new Box3();
  private readonly pickRay = new Ray();
  private readonly pickInverse = new Matrix4();
  private readonly pickPoint = new Vector3();
  private readonly pickCentre = new Vector3();
  private readonly pickSize = new Vector3();
  /** The floor's zones, grid and footprints, and what the pointer does with them in edit mode. */
  private readonly floor = new LayoutOverlay();
  private readonly zoneLabels: ZoneLabels;
  private readonly tool: LayoutTool;
  private layout: LayoutState = {
    tool: 'select', snap: true, gridStep: 1, zones: [], zonesShown: true, zoneId: null, zoneDraft: null, selection: new Set()
  };
  /** The floor is to be drawn again; the metres a pixel showed when it last was. */
  private floorDirty = true;
  private floorPixel = 0;
  /** The symbol of the panel's tray being placed: shown, the others to be placed are not. */
  private placing: string | null = null;
  private machines: Machine[] = [];
  /** Machines left out by the filter bar (kept across setMachines), and those not shown for any reason. */
  private filteredOut: ReadonlySet<string> = new Set();
  private leftOut: ReadonlySet<string> = new Set();
  private cfg: BuildingConfig = { ...DEFAULT_BUILDING };
  /** The Blender building kit's address (setBuildingKit), and whether the view is gone (a late kit is then freed). */
  private kitBase: string | null = null;
  private disposed = false;
  private resourceResolver: ((ref: string) => Promise<string | undefined>) | null = null;

  private raf = 0;
  private running = false;
  private downX = 0;
  private downY = 0;
  /** The press under way is the camera's: one the layout took (layout-tool.ts) ends in no click here. */
  private pressed = false;

  private editMode = false;
  private readonly dragPlane = new Plane(new Vector3(0, 1, 0), 0);
  private readonly dragPoint = new Vector3();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    overlay: HTMLElement,
    private readonly host: HTMLElement,
    private readonly onSelect: (id: string) => void
  ) {
    // Until the page gives the theme's sky (setSkyTheme): the former neutral grey.
    this.scene.background = new Color(0xC6_D0_DB);
    this.scene.fog = new Fog(0xC6_D0_DB, 700, 2000);

    this.camera = new PerspectiveCamera(45, this.aspect(), 0.5, 2000);
    this.camera.position.set(180, 140, 180);
    this.orthoCamera = new OrthographicCamera(-100, 100, 100, -100, 0.5, 4000);

    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    // Drawn again only when needed (shadowsDirty), not at every frame.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputColorSpace = SRGBColorSpace;
    // Khronos PBR Neutral: the palette's and the states' colours stay as they are (ACES shifted and greyed them).
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    // Ambient occlusion: off (tried in 0.11.4, setAmbientOcclusion keeps it at hand).

    this.addLights();
    // The scene and the machines' group never move: a matrix composed at each frame would make three.js
    // recompute the world matrix of everything under it (render-budget.ts).
    this.scene.matrixAutoUpdate = false;
    this.machinesGroup.matrixAutoUpdate = false;
    this.scene.add(this.machinesGroup);
    // Support gltfpack/meshopt-compressed GLBs (as the prototype did).
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.orbit = new OrbitController(this.camera, canvas);
    // The wheel over a tag zooms too.
    this.orbit.addWheelSurface(overlay);
    this.labels = new LabelManager(overlay, onSelect);
    this.labels.onDoubleClick = (id) => this.toggleCloseUp(id);
    this.zoneLabels = new ZoneLabels(overlay);
    this.scene.add(this.floor.group);
    this.boxLines.matrixAutoUpdate = false;
    this.boxLines.visible = false;
    this.boxLines.renderOrder = 10;
    this.scene.add(this.boxLines);
    this.scene.add(this.marks.group);
    this.tool = new LayoutTool(
      {
        canvas,
        floorAt: (e, height) => this.floorAt(e, height),
        machineAt: (e) => this.machineAt(e)?.id,
        pixel: () => this.metresPerPixel(),
        symbols: () => this.laidSymbols(),
        moveTo: (id, centre) => this.moveTo(id, centre),
        heightOf: (id) => this.getMachine(id)?.y ?? 0,
        redraw: (moved) => this.redrawFloor(moved)
      },
      layoutGrid(this.cfg, 1)
    );

    canvas.addEventListener('pointerdown', this.onCanvasDown);
    canvas.addEventListener('click', this.onCanvasClick);
    canvas.addEventListener('dblclick', this.onCanvasDoubleClick);
    // Anything the pointer, the wheel or the keyboard does over the view may change what it shows
    // (orbit, tag hovered…): draw the next frame.
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown'] as const) {
      host.addEventListener(type, this.invalidateView, { passive: true });
    }

    this.resize();
  }

  /** A frame is due (`shadows`: the scene changed, the shadow map too). */
  invalidate(shadows = false): void {
    this.dirty = true;
    this.layoutDirty = true;
    if (shadows) this.shadowsDirty = true;
  }

  private readonly invalidateView = (): void => this.invalidate();

  // --- public API ----------------------------------------------------------

  setBuilding(cfg: BuildingConfig): void {
    this.cfg = { ...cfg };
    // A rebuild (the building kit arriving, say) keeps the roof shown or hidden as it was.
    const roofVisible = this.roofGroup?.visible ?? true;
    if (this.buildingGroup) {
      this.scene.remove(this.buildingGroup);
      disposeObject(this.buildingGroup);
    }
    const result = this.builder.build(this.cfg);
    this.buildingGroup = result.group;
    this.roofGroup = result.roofGroup;
    this.roofGroup.visible = roofVisible;
    freezeMatrices(this.buildingGroup);
    this.scene.add(this.buildingGroup);
    // Feed the building footprint to the label layout : beyond a distance
    // from its size, the tags give way to their dots (centred at the origin).
    this.labels.setBuildingBounds({
      x1: -this.cfg.length / 2,
      x2: this.cfg.length / 2,
      z1: -this.cfg.width / 2,
      z2: this.cfg.width / 2,
      height: this.cfg.height
    });
    this.applySky();
    this.fitShadow();
    this.tool.grid = layoutGrid(this.cfg, gridStepOf(this.layout.gridStep));
    this.redrawFloor(true);
  }

  /**
   * Where the web server serves the Blender building kit (`building-kit.ts`; null: none). Loaded
   * once; a shed-roof building is then built again with the kit's frame and cladding. Missing
   * files leave the procedural building.
   */
  setBuildingKit(base: string | null): void {
    if (base === this.kitBase) return;
    this.kitBase = base;
    if (!base) {
      this.useKit(null);
      return;
    }
    void loadBuildingKit(base, this.gltfLoader).then((kit) => {
      if (this.disposed || this.kitBase !== base) {
        if (kit) disposeBuildingKit(kit);
        return;
      }
      this.useKit(kit);
    });
  }

  private useKit(kit: BuildingKit | null): void {
    const old = this.builder.kit;
    if (old === kit) return;
    this.builder.kit = kit;
    if (this.buildingGroup && this.cfg.roofType === 'shed') this.setBuilding(this.cfg);
    // After the rebuild: the former building no longer uses the former kit.
    if (old) disposeBuildingKit(old);
  }

  // --- layout: zones, grid, footprints ----------------------------------------

  /** The layout as the page has it; told at each of its renders, drawn again only when it changed. */
  setLayout(next: LayoutState): void {
    const old = this.layout;
    const same = (Object.keys(next) as (keyof LayoutState)[]).every((k) => old[k] === next[k]);
    if (same) return;
    this.layout = next;
    if (next.tool !== old.tool) this.tool.setTool(next.tool);
    this.tool.snap = next.snap;
    this.tool.zones = next.zones;
    this.tool.zoneId = next.zoneId;
    this.tool.selection = next.selection;
    this.tool.grid = layoutGrid(this.cfg, gridStepOf(next.gridStep));
    if (next.zones !== old.zones) this.zoneLabels.setZones(next.zones);
    this.showZones();
    this.applyLeftOut();
    this.redrawFloor(false);
  }

  /** What the pointer did with the symbols and the zones in edit mode; `onZoneOpen`: a zone's name clicked outside it. */
  setLayoutEvents(events: LayoutEvents & { onZoneOpen(id: string): void }): void {
    this.tool.events = {
      ...events,
      // Placed from the tray: the symbol stays shown once the page has told it is placed.
      onMoved: (moves) => {
        events.onMoved(moves);
        this.placing = null;
        this.applyLeftOut();
      }
    };
    this.zoneLabels.onPick = (id) => (this.editMode ? events.onZonePick(id) : events.onZoneOpen(id));
  }

  /** The states of the machines of each zone, on its name. */
  setZoneStats(stats: ReadonlyMap<string, ZoneStats>, words: Record<keyof ZoneStats, string>): void {
    this.zoneLabels.setStats(stats, words);
  }

  /** The iX theme's colours of the grid and the footprints, as the page resolves them. */
  setLayoutTheme(tokens: LayoutTokens): void {
    this.floor.setTokens(tokens);
    this.boxLines.material.color.setStyle(tokens.primary);
    this.redrawFloor(false);
  }

  /** The edit panel's tray: a symbol to be placed taken there follows the pointer over the floor. */
  takeFromTray(id: string, e: PointerEvent): void {
    this.tool.takeFromTray(id, e);
  }

  /** The symbols with the rectangle each one takes, those not shown and those to be placed included. */
  laidSymbols(): LaidSymbol[] {
    return this.machines.map((m) => ({
      id: m.id,
      rect: symbolRect(m, this.native(m)),
      at: { x: m.x, z: m.z },
      toPlace: m.toPlace === true,
      shown: m.mesh.visible
    }));
  }

  /** The rectangle a symbol takes, or would with other settings (`def`); null when the scene does not have it. */
  rectOf(def: MachineDef): LaidSymbol['rect'] | null {
    const native = this.natives.get(def.id);
    return native ? symbolRect(def, native) : null;
  }

  /** The position that sets a symbol's rectangle there. */
  positionFor(def: MachineDef, centre: FloorPoint): FloorPoint {
    const native = this.natives.get(def.id);
    return native ? positionAt(def, native, centre) : centre;
  }

  /** The standard footprint of a symbol's model, as shown now. */
  standardOf(id: string): [number, number] | null {
    const native = this.natives.get(id);
    return native ? standardFootprint(native) : null;
  }

  /** The symbols that moved, turned or changed size, set again where they are now; none is rebuilt. */
  syncPlacements(defs: readonly MachineDef[]): void {
    const byId = new Map(defs.map((d) => [d.id, d as unknown as Record<string, unknown>]));
    for (const m of this.machines) {
      const def = byId.get(m.id);
      const mine = m as unknown as Record<string, unknown>;
      if (!def || PLACEMENT_FIELDS.every((f) => mine[f] === def[f])) continue;
      for (const f of PLACEMENT_FIELDS) mine[f] = def[f];
      this.pose(m);
    }
    this.applyLeftOut();
    this.fitShadow();
    this.redrawFloor(true);
  }

  /** Frame a zone and what stands in it, as {@link frameOpening} frames the atelier. */
  frameZone(zone: Pick<Zone, 'x' | 'z' | 'w' | 'd'>, view: OpeningViewSetting, front: FrontSide): void {
    const inside = this.machines.filter((m) => !m.hidden && !m.toPlace && m.x >= zone.x && m.x <= zone.x + zone.w && m.z >= zone.z && m.z <= zone.z + zone.d);
    const top = Math.max(2, ...inside.map((m) => m.topY));
    this.orbit.frame(
      frameOpeningView({ min: [zone.x, 0, zone.z], max: [zone.x + zone.w, top, zone.z + zone.d] }, view, front, this.camera.fov, this.camera.aspect)
    );
  }

  private native(m: Machine): ModelBounds {
    return this.natives.get(m.id) ?? { w: m.w, d: m.d, cx: 0, cz: 0, y: 0, h: m.topY };
  }

  /**
   * What a symbol's model measures by itself (`model`: whole; `glb`: its `mf-footprint`, `ref`: the GLB it is), kept;
   * the box that counts, the atelier's for that GLB first.
   */
  private measured(id: string, model: ModelBounds, glb: ModelBounds | null, ref?: string): ModelBounds {
    this.built.set(id, { model, glb, ref });
    const { bounds } = chosenBounds(ref ? this.modelBoxes[ref] : undefined, glb, model);
    this.natives.set(id, bounds);
    return bounds;
  }

  /** The atelier's boxes of its GLB models: the symbols showing one that changed are set again, none is rebuilt. */
  setModelBoxes(boxes: ModelBoxes): void {
    if (boxes === this.modelBoxes) return;
    this.modelBoxes = boxes;
    let moved = false;
    for (const m of this.machines) {
      const built = this.built.get(m.id);
      if (!built?.ref) continue;
      const before = this.natives.get(m.id);
      const after = this.measured(m.id, built.model, built.glb, built.ref);
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      this.pose(m);
      moved = true;
    }
    if (!moved) return;
    this.fitShadow();
    this.redrawFloor(true);
  }

  /** The box of a symbol's GLB model as the edit panel shows it: the one that counts, and where it comes from; null until its GLB is shown. */
  modelBoxOf(id: string): { box: ModelBox; source: ModelBoxSource } | null {
    const built = this.built.get(id);
    if (!built?.ref) return null;
    const { bounds, source } = chosenBounds(this.modelBoxes[built.ref], built.glb, built.model);
    return { box: boxOf(bounds), source };
  }

  /** A machine's box in its own frame, into {@link pickBox}: a billboard's is square, its card turning to face the camera. */
  private localBox(m: Machine): Box3 {
    const b = this.native(m);
    const side = Math.max(b.w, b.d);
    const [w, d] = m.type === 'billboard' ? [side, side] : [b.w, b.d];
    this.pickBox.min.set(b.cx - w / 2, b.y, b.cz - d / 2);
    this.pickBox.max.set(b.cx + w / 2, b.y + b.h, b.cz + d / 2);
    return this.pickBox;
  }

  /** How far along a ray it meets a machine's box; null: it does not. */
  private boxHit(m: Machine, ray: Ray): number | null {
    const box = this.localBox(m);
    m.mesh.updateWorldMatrix(true, false);
    this.pickRay.copy(ray).applyMatrix4(this.pickInverse.copy(m.mesh.matrixWorld).invert());
    const hit = this.pickRay.intersectBox(box, this.pickPoint);
    return hit ? hit.applyMatrix4(m.mesh.matrixWorld).distanceTo(ray.origin) : null;
  }

  /** The box of the symbol selected in edit mode, drawn over it. */
  private placeBoxLines(): void {
    const m = this.editMode && this.selectedId ? this.getMachine(this.selectedId) : undefined;
    this.boxLines.visible = m?.mesh.visible === true;
    if (!m || !this.boxLines.visible) return;
    const box = this.localBox(m);
    m.mesh.updateWorldMatrix(true, false);
    this.boxLines.matrix
      .compose(box.getCenter(this.pickCentre), this.boxLines.quaternion, box.getSize(this.pickSize))
      .premultiply(m.mesh.matrixWorld);
    this.boxLines.matrixWorldNeedsUpdate = true;
  }

  private moveTo(id: string, centre: FloorPoint): FloorPoint {
    const m = this.getMachine(id);
    if (!m) return centre;
    if (m.toPlace && this.leftOut.has(id)) {
      this.placing = id;
      this.applyLeftOut();
    }
    const at = positionAt(m, this.native(m), centre);
    m.x = at.x;
    m.z = at.z;
    this.pose(m);
    return at;
  }

  private redrawFloor(moved: boolean): void {
    this.marksDirty = true;
    // A tray symbol given up goes back to the tray.
    if (moved && this.placing && !this.tool.carrying && this.getMachine(this.placing)?.toPlace) {
      this.placing = null;
      this.applyLeftOut();
    }
    this.floorDirty = true;
    this.zoneLabels.setZones(this.tool.shownZones());
    this.invalidate(moved);
  }

  private showZones(): void {
    const { tool, zonesShown } = this.layout;
    this.zoneLabels.setVisible(zonesShown || (this.editMode && tool === 'zones'));
  }

  /** The metres one pixel of the screen shows (at the point looked at, in perspective). */
  private metresPerPixel(): number {
    const { target } = this.orbit.getPose();
    const dist = this.camera.position.distanceTo(new Vector3(target[0], target[1], target[2])) || 1;
    return (2 * Math.tan((this.camera.fov * Math.PI) / 360) * dist) / (this.host.clientHeight || 1);
  }

  /** The zones, the grid and the footprints, drawn when something of them changed or the zoom did. */
  private drawFloor(): void {
    const pixel = this.metresPerPixel();
    if (!this.floorDirty && Math.abs(pixel / this.floorPixel - 1) < 0.05) return;
    this.floorDirty = false;
    this.floorPixel = pixel;
    const { tool, zonesShown, zoneId, zoneDraft, selection } = this.layout;
    const laying = this.editMode && (tool === 'layout' || this.tool.carrying);
    const gridOn = this.editMode && (tool !== 'select' || this.tool.carrying);
    const symbols = laying || (this.editMode && selection.size > 1) ? this.laidSymbols().filter((k) => k.shown && (!k.toPlace || k.id === this.placing)) : [];
    // A gesture going on draws what it holds: the zone typed in the panel waits for it to end.
    const typed = this.editMode && tool === 'zones' && !this.tool.carrying && !this.tool.draft ? zoneDraft : null;
    const zones = zonesShown || (this.editMode && tool === 'zones') ? this.tool.shownZones() : [];
    this.floor.draw({
      building: this.cfg,
      grid: gridOn ? this.tool.grid : null,
      zones: typed ? zones.map((k) => (k.id === typed.id ? typed : k)) : zones,
      zoneId: this.editMode && tool === 'zones' ? zoneId : null,
      refused: this.tool.refused || typed !== null,
      symbols: laying ? symbols : symbols.filter((k) => selection.has(k.id)),
      selected: selection,
      overlaps: laying ? overlapping(symbols) : new Set(),
      draft: this.tool.draft,
      through: laying || gridOn,
      pixel
    });
  }

  setMachines(defs: MachineDef[]): void {
    this.scene.remove(this.machinesGroup);
    for (const instance of this.instances.values()) instance.dispose();
    this.instances.clear();
    this.natives.clear();
    this.built.clear();
    disposeObject(this.machinesGroup);
    this.machinesGroup = new Group();
    this.machinesGroup.matrixAutoUpdate = false;
    this.scene.add(this.machinesGroup);
    this.machines = defs.map((def) => this.createMachine(def));
    this.marksFrom = performance.now() / 1000;
    // The models no machine shows any longer are freed.
    this.models.keepOnly(new Set(defs.flatMap((d) => [d.glbUrl, d.familyGlbUrl].filter((r): r is string => Boolean(r)))));
    this.labels.setMachines(this.machines);
    this.applyLeftOut();
    this.fitShadow();
    this.redrawFloor(true);
  }

  /** One machine whose settings changed, rebuilt alone: the others are not touched (an edit shown while it is made). */
  replaceMachine(def: MachineDef): void {
    const i = this.machines.findIndex((m) => m.id === def.id);
    if (i < 0) return;
    const old = this.machines[i];
    this.instances.get(def.id)?.dispose();
    this.instances.delete(def.id);
    this.machinesGroup.remove(old.mesh);
    disposeObject(old.mesh);
    const machine = this.createMachine(def);
    this.machines[i] = machine;
    this.labels.replaceMachine(machine);
    this.applyLeftOut();
    this.fitShadow();
    this.redrawFloor(true);
  }

  /** A resource whose file was replaced (graphics catalogue): the symbols showing it are built again from the new file. */
  reloadResource(ref: string): void {
    const showing = this.machines.filter((m) => modelRef(m) === ref || (m.type === 'billboard' && m.billboardUrl === ref));
    if (showing.length === 0) return;
    // The former model is freed after this turn, once every machine showing it has been rebuilt.
    this.models.forget(ref);
    for (const m of showing) this.replaceMachine(m);
  }

  setRoofVisible(visible: boolean): void {
    if (this.roofGroup) this.roofGroup.visible = visible;
    this.invalidate(true);
  }

  setLabelsEnabled(on: boolean): void {
    this.labels.setEnabled(on);
    this.invalidate();
  }

  /** Hide the machines left out by the filter bar (mesh, tag, picking); the others show again. */
  setFilteredOut(ids: ReadonlySet<string>): void {
    this.filteredOut = ids;
    this.applyLeftOut();
  }

  /** The machines not shown: filtered out, or waiting in the tray of the layout tool to be placed. */
  private applyLeftOut(): void {
    const ids = new Set(this.filteredOut);
    if (this.editMode && this.layout.tool === 'layout') {
      for (const m of this.machines) if (m.toPlace && m.id !== this.placing) ids.add(m.id);
    }
    // Told again at each re-render of the page (live values): nothing to draw when the set is the same.
    if (ids.size === this.leftOut.size && [...ids].every((id) => this.leftOut.has(id)) && this.machines.every((m) => m.mesh.visible === (!m.hidden && !ids.has(m.id)))) return;
    this.leftOut = ids;
    for (const m of this.machines) m.mesh.visible = !m.hidden && !ids.has(m.id);
    this.labels.setFilteredOut(ids);
    this.floorDirty = true;
    this.marksDirty = true;
    this.invalidate(true);
  }

  /** The atelier's state mappings (none: the built-in one): each machine is shown with its own. */
  setStateMappings(mappings: readonly StateMapping[]): void {
    this.mappings = mappings.length > 0 ? mappings : DEFAULT_STATE_MAPPINGS;
    this.labels.setLook((m) => machineStateLook(this.mappings, m));
    for (const m of this.machines) this.showState(m);
    this.marksDirty = true;
    this.invalidate();
  }

  /** Whether a curtain of light rises from each mark on the floor (`DisplayConfig.floorCurtain`). */
  setFloorCurtain(shown: boolean): void {
    this.marks.setCurtains(shown);
    this.invalidate();
  }

  /** Which machines are marked on the floor (`DisplayConfig.floorMarks`). */
  setFloorMarks(mode: FloorMarks | undefined): void {
    if (mode === this.floorMarks) return;
    this.floorMarks = mode;
    this.marksDirty = true;
    this.invalidate();
  }

  /**
   * The marks drawn again from the machines' states and rectangles. None in edit mode, where the floor shows the layout
   * (its overlaps in red too); a hidden or filtered-out machine, or one to place, has none.
   */
  private refreshMarks(now: number): void {
    this.marksDirty = false;
    const marked = new Map<string, string>();
    const marks: AlertMark[] = [];
    if (!this.editMode) {
      for (const m of this.machines) {
        if (!m.mesh.visible || m.toPlace) continue;
        const look = machineStateLook(this.mappings, m);
        if (!isMarked(this.floorMarks, look.def, look.offline, machineMapping(this.mappings, m).normalState)) continue;
        marked.set(m.id, m.state);
        marks.push({ id: m.id, rect: symbolRect(m, this.native(m)), color: look.color, fault: Boolean(look.def && isFaultState(look.def)) });
      }
    }
    this.markStarts = markStarts(this.markStarts, marked, now, now - this.marksFrom > MARKS_SETTLE_S);
    this.marks.set(marks, this.markStarts);
  }

  /** What a GLB machine plays in a state (undefined: its run animation while producing); told again when it changes. */
  setStateAnimations(chosen: (machine: MachineDef, state: string) => StateAnimation | undefined): void {
    this.stateAnimation = chosen;
    for (const m of this.machines) this.showState(m);
    this.invalidate();
  }

  /** The names of the animations in a GLB model; none when it cannot be loaded. */
  async animationsOf(ref: string): Promise<string[]> {
    const model = await this.loadModel(ref)?.catch(() => null);
    return [...new Set(model?.animations.map((a) => a.name) ?? [])];
  }

  /** The animations of a GLB machine's model that follow a value; told again when they change. */
  setValueAnimations(of: (machine: MachineDef) => Record<string, ValueAnimation>): void {
    this.valueAnimation = of;
    for (const m of this.machines) this.showDrives(m);
    this.invalidate();
  }

  /** Set an animation following a value on a machine by hand, to see it (`null`: back to its value). */
  tryDrive(id: string, clip: string, progress: number | null): void {
    this.instances.get(id)?.tryDrive(clip, progress);
    this.invalidate();
  }

  /** Play an animation on a machine whatever its state, to see it (`null`: back to its state's). */
  tryAnimation(id: string, animation: StateAnimation | null): void {
    this.instances.get(id)?.tryOut(animation);
    this.invalidate();
  }

  /** Switch the scene camera type: '3d' = perspective, '2d' = orthographic. */
  setCameraMode(mode: '3d' | '2d'): void {
    if (mode !== this.cameraMode) this.closeUp.reset();
    this.cameraMode = mode;
    // 2D is a plan: zoom and pan only, the angle stays straight down (#57).
    this.orbit.setPlanLock(mode === '2d');
    this.invalidate();
  }

  /** Notified when the user rotates the camera (left-drag or nav arrows). */
  /** Notified when the user moves the camera in any way (#72) — not for the opening framing. */
  setOnUserMove(cb: () => void): void {
    this.orbit.onUserMove = cb;
  }

  setOnRotate(cb: () => void): void {
    this.orbit.onRotate = cb;
  }

  focusMachine(id: string): void {
    const pose = this.closePose(id);
    if (pose) this.orbit.setFocus(pose.pos, pose.target);
  }

  /** Double click on a machine: close to it; again, back to the camera before (close-up.ts). */
  private toggleCloseUp(id: string): void {
    const near = this.closePose(id);
    if (!near) return;
    const pose = this.closeUp.toggle(id, this.orbit.getGoal(), near);
    this.orbit.setFocus(pose.pos, pose.target);
  }

  /** The camera close to a machine, before its front (its own +Z), all of it in view; null for a hidden one. */
  private closePose(id: string): CameraPose | null {
    const m = this.machines.find((x) => x.id === id);
    // Hidden machines are not drawn in the scene, so there is nothing to frame —
    // keep the current viewpoint (the popup still opens via the selection).
    if (!m || m.hidden) return null;
    // Frame the whole machine: fit its current bounding sphere into the view
    // frustum, rather than flying to a fixed (too-close) offset.
    const box = new Box3().setFromObject(m.mesh);
    const center = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    const radius = 0.5 * Math.hypot(size.x, size.y, size.z) || 5;
    const halfV = ((this.camera.fov * Math.PI) / 180) / 2;
    const halfH = Math.atan(Math.tan(halfV) * this.camera.aspect);
    const FIT_MARGIN = 1.3;
    const dist = (radius / Math.min(Math.sin(halfV), Math.sin(halfH))) * FIT_MARGIN;
    const pos = new Vector3(...frontDirection(m.mesh.rotation.y)).multiplyScalar(dist).add(center);
    return { pos: [pos.x, pos.y, pos.z], target: [center.x, center.y, center.z] };
  }

  /**
   * Frame the opening view of the atelier (#70): the box of the placed symbols (the floor when
   * there is none), seen from the building's `front` side, in `view.mode` — the caller has set
   * the camera mode first (3D for `tilted`, 2D otherwise). In `tilted-ortho` the 2D mode stays
   * locked at the tilt: zoom and pan only, as the plan (#57).
   */
  frameOpening(view: OpeningViewSetting, front: FrontSide, { immediate = false } = {}): void {
    const box = symbolsBox(this.machines) ?? floorBox(this.cfg);
    const pose = frameOpeningView(box, view, front, this.camera.fov, this.camera.aspect);
    if (view.mode === 'tilted-ortho') this.orbit.setPlanLock(true, { theta: pose.theta, phi: pose.phi });
    else if (view.mode === 'plan') this.orbit.setPlanLock(this.cameraMode === '2d', { theta: pose.theta, phi: pose.phi });
    this.orbit.frame(pose, { immediate });
  }

  /** The symbols as the opening-view preview draws them: footprints, heights, "à placer", hidden. */
  previewSymbols(): { bbox: Machine['bbox']; topY: number; toPlace?: boolean; hidden?: boolean }[] {
    return this.machines.map((m) => ({ bbox: { ...m.bbox }, topY: m.topY, toPlace: m.toPlace, hidden: m.hidden }));
  }

  resetView(): void {
    this.orbit.reset();
  }

  orbitBy(dTheta: number, dPhi: number): void {
    this.orbit.orbitBy(dTheta, dPhi);
  }

  zoomBy(factor: number): void {
    this.orbit.zoomBy(factor);
  }

  panBy(dx: number, dy: number): void {
    this.orbit.panBy(dx, dy);
  }

  setView(preset: ViewPreset): void {
    this.orbit.setView(preset);
  }

  /** Capture the current camera pose (to save as a viewpoint). */
  captureView(): { pos: [number, number, number]; target: [number, number, number] } {
    return this.orbit.getPose();
  }

  /** Restore a saved camera pose. */
  applyView(pos: [number, number, number], target: [number, number, number]): void {
    this.orbit.setFocus(pos, target);
  }

  /** Ambient occlusion on or off (ambient-occlusion.ts); ignored where the GPU cannot draw it. */
  setAmbientOcclusion(on: boolean): void {
    if (on === Boolean(this.ao)) return;
    if (on && AmbientOcclusion.supported(this.renderer)) this.ao = new AmbientOcclusion(this.scene, this.camera);
    else {
      this.ao?.dispose();
      this.ao = null;
    }
    this.invalidate();
  }

  /**
   * The sky and the fog in the colours of the iX theme (light or dark), from its tokens as the page
   * resolves them; called again when the theme changes. An atelier with its own sky
   * (`BuildingConfig.sky`) keeps it.
   */
  setSkyTheme(tokens: SkyTokens): void {
    this.skyTokens = tokens;
    this.applySky();
  }

  /** The atelier's own sky, else the theme's. The fog is the horizon's colour. */
  private applySky(): void {
    const own = chosenSky(this.cfg.sky);
    const colors = own
      ? { zenith: new Color(own.zenith), horizon: new Color(own.horizon) }
      : this.skyTokens && skyColors(this.skyTokens);
    if (!colors) return;
    this.sky.setColors(colors);
    this.scene.background = this.sky.texture;
    (this.scene.fog as Fog).color.copy(colors.horizon);
    this.invalidate();
  }

  /** The machine whose detail card is open (null: none): outlined, seen through what hides it. */
  setSelected(id: string | null): void {
    if (id === this.selectedId) return;
    this.selectedId = id;
    this.invalidate();
  }

  getMachine(id: string): Machine | undefined {
    return this.machines.find((m) => m.id === id);
  }

  /** Provide a resolver that turns a `dp:<name>` GLB reference into a loadable URL. */
  /** Resolver for DP-backed resource refs (GLB models and billboard icons). */
  setResourceResolver(fn: (ref: string) => Promise<string | undefined>): void {
    this.resourceResolver = fn;
  }

  /** Edit mode: the pointer selects and lays out (layout-tool.ts) before it moves the camera. */
  setEditMode(on: boolean): void {
    this.editMode = on;
    this.labels.setEditMode(on);
    this.tool.setEnabled(on);
    this.showZones();
    this.applyLeftOut();
    this.redrawFloor(false);
  }

  /** Push live datapoint-driven updates (state / KPI / production info) onto a machine. */
  updateMachineLive(
    id: string,
    patch: {
      state?: MachineState;
      kpis?: Kpi[];
      stopCause?: string | number;
      stopCauseLabel?: string;
      workOrder?: string | number;
      operation?: string | number;
      alarmCode?: string | number;
      connected?: boolean;
      tiltAngle?: number;
      clipValues?: Record<string, number>;
      kpiCalcValues?: Record<string, number>;
      kpiCalcColors?: Record<string, string>;
      aliRiskScore?: number;
      aliRiskLabel?: string;
      aliRiskColor?: string;
      toPlace?: boolean;
    }
  ): void {
    const m = this.machines.find((x) => x.id === id);
    if (!m) return;
    if (patch.tiltAngle !== undefined) {
      m.tiltAngle = patch.tiltAngle;
      // Negative rotation about X lifts the front of the floor-hinged cradle.
      const tiltGroup = m.mesh.getObjectByName('mf-tilt');
      if (tiltGroup) {
        tiltGroup.rotation.x = -((patch.tiltAngle * Math.PI) / 180);
        tiltGroup.updateMatrix();
      }
    }
    if (patch.clipValues !== undefined) {
      m.clipValues = patch.clipValues;
      this.showDrives(m);
    }
    if (patch.state) m.state = patch.state;
    if (patch.kpis) m.kpis = patch.kpis;
    if (patch.stopCause !== undefined) m.stopCause = patch.stopCause;
    if (patch.stopCauseLabel !== undefined) m.stopCauseLabel = patch.stopCauseLabel;
    if (patch.workOrder !== undefined) m.workOrder = patch.workOrder;
    if (patch.alarmCode !== undefined) m.alarmCode = patch.alarmCode;
    if (patch.operation !== undefined) m.operation = patch.operation;
    if (patch.connected !== undefined) m.connected = patch.connected;
    if (patch.kpiCalcValues !== undefined) m.kpiCalcValues = patch.kpiCalcValues;
    if (patch.kpiCalcColors !== undefined) m.kpiCalcColors = patch.kpiCalcColors;
    // Assign on key presence (not value) so a removed link / missing asset clears it.
    if ('aliRiskScore' in patch) m.aliRiskScore = patch.aliRiskScore;
    if ('aliRiskLabel' in patch) m.aliRiskLabel = patch.aliRiskLabel;
    if ('aliRiskColor' in patch) m.aliRiskColor = patch.aliRiskColor;
    if ('toPlace' in patch) m.toPlace = patch.toPlace;
    if (patch.state !== undefined || patch.connected !== undefined) {
      this.showState(m);
      this.marksDirty = true;
    }
    // A tilted cradle casts another shadow; the rest only changes the tag and the state light, drawn at LIVE_FPS.
    if (patch.tiltAngle !== undefined) this.invalidate(true);
    else this.liveDirty = true;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.invalidate(true);
    this.lastAnim = performance.now();
    this.tick(this.lastAnim);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  resize(): void {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // setSize clears the canvas: draw again now, not at the next frame — a panel opening
    // beside the view must not flash it black (a slow GPU takes a while to the next frame).
    if (this.running) {
      this.layoutDirty = true;
      this.renderFrame();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown'] as const) {
      this.host.removeEventListener(type, this.invalidateView);
    }
    for (const instance of this.instances.values()) instance.dispose();
    this.instances.clear();
    this.canvas.removeEventListener('pointerdown', this.onCanvasDown);
    this.canvas.removeEventListener('click', this.onCanvasClick);
    this.canvas.removeEventListener('dblclick', this.onCanvasDoubleClick);
    this.tool.dispose();
    this.floor.dispose();
    this.zoneLabels.dispose();
    this.orbit.dispose();
    this.labels.dispose();
    if (this.buildingGroup) disposeObject(this.buildingGroup);
    if (this.builder.kit) disposeBuildingKit(this.builder.kit);
    this.builder.kit = null;
    disposeObject(this.machinesGroup);
    this.models.dispose();
    this.outline.dispose();
    this.boxLines.geometry.dispose();
    this.marks.dispose();
    this.boxLines.material.dispose();
    this.ao?.dispose();
    this.sky.dispose();
    this.envMap?.dispose();
    this.materials.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // --- internals -------------------------------------------------------------

  private aspect(): number {
    const w = this.host?.clientWidth || window.innerWidth;
    const h = this.host?.clientHeight || window.innerHeight;
    return w / h;
  }

  private addLights(): void {
    // Image-based light (a neutral room, prefiltered once): metal and paint of the PBR models
    // (Blender GLBs) read right; it replaces the former ambient, rim and fill lights.
    const pmrem = new PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.envMap;
    const sky = new HemisphereLight(0x9A_B0_CC, 0x47_50_5E, 0.35);
    // Every light on the outline's layer as well (selection-outline.ts).
    sky.layers.enable(OUTLINE_LAYER);
    this.scene.add(sky);

    const sun = new DirectionalLight(0xFF_F4_DC, 1.6);
    sun.layers.enable(OUTLINE_LAYER);
    sun.castShadow = true;
    const mapSize = this.renderer.capabilities.maxTextureSize >= 2 * SHADOW_MAP_SIZE ? SHADOW_MAP_SIZE : SHADOW_MAP_SIZE_SMALL;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.bias = -0.0004;
    this.scene.add(sun, sun.target);
    this.sun = sun;
    this.fitShadow();

    for (let i = 0; i < ACCENT_POOL_SIZE; i++) {
      const pl = new PointLight(0xFF_FF_FF, 0, 20, 2);
      pl.layers.enable(OUTLINE_LAYER);
      pl.visible = false;
      this.scene.add(pl);
      this.accentPool.push(pl);
    }
  }

  /**
   * Frame the sun's shadow on what casts and receives it: the box of the building and the machines
   * (some stand outside), plus a margin, as the sun sees it — its corners projected on the shadow
   * camera's axes — so the map's texels land where the shadows are. (A square holding the box's
   * bounding circle spent most of them on nothing, the more so for a long building.)
   */
  private fitShadow(): void {
    if (!this.sun) return;
    let hx = this.cfg.length / 2;
    let hz = this.cfg.width / 2;
    let top = this.cfg.height;
    for (const m of this.machines) {
      hx = Math.max(hx, Math.abs(m.x) + m.w / 2);
      hz = Math.max(hz, Math.abs(m.z) + m.d / 2);
      top = Math.max(top, m.topY);
    }
    hx += SHADOW_MARGIN;
    hz += SHADOW_MARGIN;
    const reach = Math.hypot(hx, hz, top) * 2;
    this.sun.target.position.set(0, 0, 0);
    this.sun.position.copy(SUN_DIR).multiplyScalar(reach);
    // The shadow camera's axes: it looks from the sun at the target, up the world's Y (as three.js orients it).
    const right = new Vector3();
    const up = new Vector3();
    new Matrix4().lookAt(this.sun.position, this.sun.target.position, new Vector3(0, 1, 0)).extractBasis(right, up, new Vector3());
    let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
    const corner = new Vector3();
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? hx : -hx, i & 2 ? top : 0, i & 4 ? hz : -hz);
      const x = corner.dot(right);
      const y = corner.dot(up);
      x1 = Math.min(x1, x);
      x2 = Math.max(x2, x);
      y1 = Math.min(y1, y);
      y2 = Math.max(y2, y);
    }
    Object.assign(this.sun.shadow.camera, { left: x1, right: x2, top: y2, bottom: y1, near: 1, far: reach * 2 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.shadowsDirty = true;
  }

  private createMachine(def: MachineDef): Machine {
    const mesh = buildMachine(def, this.materials);
    const native = this.measured(def.id, nativeSize(mesh), null);
    this.applyPose(mesh, def, native);
    mesh.visible = !def.hidden;
    mesh.userData['machineId'] = def.id;
    freezeMatrices(mesh);
    this.machinesGroup.add(mesh);

    const box = new Box3().setFromObject(mesh);
    const w = Math.max(3, box.max.x - box.min.x);
    const d = Math.max(3, box.max.z - box.min.z);
    const topY = box.max.y + 0.5;

    const machine: Machine = {
      ...def,
      mesh,
      w,
      d,
      topY,
      bbox: { x1: def.x - w / 2, x2: def.x + w / 2, z1: def.z - d / 2, z2: def.z + d / 2 },
      focus: { pos: [def.x + 15, 15, def.z + 15], target: [def.x, 2, def.z] },
      suppressLabel: def.hidden === true || def.showName !== true,
      accentConfig: this.accentConfigFor(def)
    };
    // Not imported in the project, the model of its family leaves the machine its procedural model.
    const ref = modelRef(def);
    if (ref) this.loadGlb(machine, ref, ref === def.glbUrl);
    if (def.type === 'billboard' && def.billboardUrl) this.loadBillboard(machine, def.billboardUrl);
    return machine;
  }

  /** Where the model stands, how it is turned and its size, from the symbol's settings (footprint.ts). */
  private applyPose(mesh: Object3D, def: MachineDef, native: ModelBounds): void {
    const origin = modelOrigin(def, native);
    mesh.position.set(origin.x, def.y ?? 0, origin.z);
    mesh.rotation.y = ((def.rotationY ?? 0) * Math.PI) / 180;
    mesh.scale.setScalar(modelScale(def, native));
  }

  /** A symbol of the scene set again where its settings say. */
  private pose(m: Machine): void {
    const { x: scale } = m.mesh.scale;
    const { y: turned } = m.mesh.rotation;
    this.applyPose(m.mesh, m, this.native(m));
    m.mesh.updateMatrix();
    if (m.mesh.scale.x !== scale || m.mesh.rotation.y !== turned) this.measure(m);
    m.bbox = { x1: m.x - m.w / 2, x2: m.x + m.w / 2, z1: m.z - m.d / 2, z2: m.z + m.d / 2 };
    m.focus = { pos: [m.x + 15, 15, m.z + 15], target: [m.x, 2, m.z] };
  }

  private measure(m: Machine): void {
    const box = new Box3().setFromObject(m.mesh);
    m.w = Math.max(1, box.max.x - box.min.x);
    m.d = Math.max(1, box.max.z - box.min.z);
    m.topY = box.max.y + 0.5;
  }

  /** True for a passthrough (already-loadable) URL — not a `dp:` resource ref. */
  private isDirectUrl(ref: string): boolean {
    return ref.startsWith('data:') || ref.startsWith('http') || ref.startsWith('/');
  }

  /**
   * Load the GLB/glTF model of reference `ref` — once per scene, shared by every machine that
   * shows it (model-cache.ts) — and put this machine's instance of it in place. A missing
   * resource turns the machine into a cabinet when the model was its own (`fallback`); a missing
   * family model leaves the shape it already has.
   */
  private loadGlb(machine: Machine, ref: string, fallback: boolean): void {
    void this.loadModel(ref)?.then(
      (model) => {
        // The machines were rebuilt meanwhile: this one is no longer shown.
        if (!this.machines.includes(machine)) return;
        if (model) this.placeGlb(machine, model, ref);
        else if (fallback) this.swapToFallback(machine); // resource deleted
      },
      keepPlaceholderOnError
    );
  }

  private loadModel(ref: string): Promise<LoadedModel | null> | undefined {
    const resolver = this.resourceResolver;
    if (this.isDirectUrl(ref)) return this.models.load(ref, () => Promise.resolve(ref));
    return resolver ? this.models.load(ref, () => resolver(ref)) : undefined;
  }

  /** Resolve the reference if needed, then apply the billboard icon texture. */
  private loadBillboard(machine: Machine, ref: string): void {
    if (this.isDirectUrl(ref)) {
      applyBillboardTexture(machine.mesh, ref, this.invalidateView);
    } else if (this.resourceResolver) {
      void this.resourceResolver(ref).then((url) => {
        if (url) applyBillboardTexture(machine.mesh, url, this.invalidateView);
        else this.swapToFallback(machine); // resource deleted
      });
    }
  }

  /** Replace a machine whose resource was deleted with a 3D cabinet placeholder. */
  private swapToFallback(machine: Machine): void {
    const old = machine.mesh;
    const fresh = buildMachine({ ...machine, type: 'cabinet' }, this.materials);
    const native = this.measured(machine.id, nativeSize(fresh), null);
    this.applyPose(fresh, machine, native);
    fresh.visible = old.visible;
    fresh.userData['machineId'] = machine.id;
    freezeMatrices(fresh);
    this.machinesGroup.add(fresh);
    this.machinesGroup.remove(old);
    this.instances.get(machine.id)?.dispose();
    this.instances.delete(machine.id);
    disposeObject(old);
    machine.mesh = fresh;
    this.redrawFloor(true);
  }

  // eslint-disable-next-line max-lines-per-function -- 1:1 port of the prototype's GLB normalisation
  private placeGlb(machine: Machine, model: LoadedModel, ref: string): void {
    const instance = new ModelInstance(model, machine.color);
    const root = instance.root;
    // Auto-scale mm → m when the model is modelled in millimetres.
    const size1 = new Box3().setFromObject(root).getSize(new Vector3());
    if (Math.max(size1.x, size1.y, size1.z) > MM_TO_M_THRESHOLD) {
      root.scale.setScalar(MM_TO_M_SCALE);
    }

    // The box the model brings (model-box.ts): measured where it stands, then taken out of what is drawn.
    const footprint = root.getObjectByName(FOOTPRINT_NODE);
    const footprintBox = footprint ? new Box3().setFromObject(footprint) : null;
    footprint?.removeFromParent();

    // Recentre on X/Z and sit the model on Y = 0.
    const box = new Box3().setFromObject(root);
    const center = box.getCenter(new Vector3());
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= box.min.y;
    footprintBox?.translate(new Vector3(-center.x, -box.min.y, -center.z));

    // Shadows + ensure a standard material, preserving vertex colours.
    root.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const geom = mesh.geometry as { attributes?: { color?: unknown } } | undefined;
      const hasColors = Boolean(geom?.attributes?.color);
      const mat = mesh.material as
        | { isMeshStandardMaterial?: boolean; color?: Color; vertexColors?: boolean; needsUpdate?: boolean }
        | undefined;
      if (mat && !mat.isMeshStandardMaterial) {
        mesh.material = new MeshStandardMaterial({
          color: mat.color ? mat.color.clone() : new Color(0xA0_A4_AD),
          vertexColors: hasColors,
          metalness: 0.35,
          roughness: 0.7
        });
      } else if (mat && hasColors) {
        mat.vertexColors = true;
        mat.needsUpdate = true;
      }
    });

    const native = this.measured(machine.id, nativeSize(root), footprintBox && !footprintBox.isEmpty() ? boundsOfBox(footprintBox) : null, ref);
    machine.mesh.clear();
    machine.mesh.add(root);
    this.applyPose(machine.mesh, machine, native);
    machine.mesh.updateMatrix();
    this.instances.get(machine.id)?.dispose();
    this.instances.set(machine.id, instance);
    this.showState(machine);
    this.showDrives(machine);
    this.measure(machine);
    freezeMatrices(root);
    this.fitShadow();
    this.redrawFloor(true);
  }

  /** A GLB machine shows its state: LED colour, and the animation of that state. */
  private showState(machine: Machine): void {
    const instance = this.instances.get(machine.id);
    if (!instance) return;
    // Its own mapping's colour and producing states: two mappings may colour one state key differently.
    const look = machineStateLook(this.mappings, machine);
    const state = look.offline ? 'disconnected' : machine.state;
    const running = !look.offline && (look.def?.running ?? machine.state === 'ok');
    instance.setState(look.color, running, this.stateAnimation(machine, state));
  }

  /** A GLB machine's animations following a value, where its live values set them. */
  private showDrives(machine: Machine): void {
    this.instances.get(machine.id)?.setDrives(clipProgresses(this.valueAnimation(machine), machine.clipValues));
  }

  private accentConfigFor(def: MachineDef): AccentConfig | undefined {
    const tag = `${def.name} ${def.type}`.toLowerCase();
    if (tag.includes('four')) return { color: 0xFF_7A_2D, intensity: 2.2, distance: 22, yOffset: 4 };
    if (tag.includes('robot')) return { color: 0x60_A5_FA, intensity: 1.2, distance: 14, yOffset: 5.5 };
    if (def.state === 'maint') return { color: 0x3B_82_F6, intensity: 0.8, distance: 10, yOffset: 3 };
    return undefined;
  }

  private updateAccentLights(): void {
    const candidates = this.machines
      .filter((m) => m.accentConfig)
      .map((m) => ({ m, dist: this.camera.position.distanceToSquared(m.mesh.position) }))
      .sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < ACCENT_POOL_SIZE; i++) {
      const pl = this.accentPool[i];
      const c = candidates[i];
      if (c?.m.accentConfig) {
        const cfg = c.m.accentConfig;
        pl.visible = true;
        pl.color.setHex(cfg.color);
        pl.intensity = cfg.intensity;
        pl.distance = cfg.distance;
        pl.position.set(c.m.mesh.position.x, cfg.yOffset, c.m.mesh.position.z);
      } else {
        pl.visible = false;
        pl.intensity = 0;
      }
    }
  }

  /** A click (not a drag): a machine is selected; in edit mode (a machine is then the layout's), the floor lets the selection go. */
  private handleCanvasClick(e: MouseEvent): void {
    const pressed = this.pressed;
    this.pressed = false;
    if (!pressed || Math.hypot(e.clientX - this.downX, e.clientY - this.downY) > DRAG_THRESHOLD_PX) return;
    const m = this.machineAt(e);
    if (m) {
      if (!this.editMode) this.onSelect(m.id);
      return;
    }
    if (this.editMode) this.tool.events?.onArea([]);
  }

  /** A double click on a machine, outside edit mode: the camera close to it, or back. */
  private readonly onCanvasDoubleClick = (e: MouseEvent): void => {
    if (this.editMode) return;
    const m = this.machineAt(e);
    if (m) this.toggleCloseUp(m.id);
  };

  private setPointer(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
  }

  /** The point under the pointer at a height over the floor. */
  private floorAt(e: MouseEvent, height = 0): FloorPoint | null {
    this.setPointer(e);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera());
    this.dragPlane.constant = -height;
    const p = this.raycaster.ray.intersectPlane(this.dragPlane, this.dragPoint);
    return p && { x: p.x, z: p.z };
  }

  /**
   * The machine whose box (model-box.ts) the pointer is on, the nearest to the camera — not its triangles: a gap of
   * the model does not let the click through, a part outside the box does not take it. Hidden or filtered out: none.
   */
  private machineAt(e: MouseEvent): Machine | undefined {
    this.setPointer(e);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera());
    let best: Machine | undefined;
    let bestDist = Infinity;
    for (const m of this.machines) {
      if (!m.mesh.visible) continue;
      const dist = this.boxHit(m, this.raycaster.ray);
      if (dist !== null && dist < bestDist) {
        bestDist = dist;
        best = m;
      }
    }
    return best;
  }

  /** The camera used for rendering / projection (orthographic in 2D mode). */
  private activeCamera(): PerspectiveCamera | OrthographicCamera {
    return this.cameraMode === '2d' ? this.orthoCamera : this.camera;
  }

  /** Mirror the perspective orbit pose onto the orthographic camera, sizing its
   * frustum so the framing matches at the focus distance. */
  private syncOrtho(): void {
    const cam = this.camera;
    this.orthoCamera.position.copy(cam.position);
    this.orthoCamera.quaternion.copy(cam.quaternion);
    const { target } = this.orbit.getPose();
    const dist = cam.position.distanceTo(new Vector3(target[0], target[1], target[2])) || 1;
    const halfH = Math.tan(((cam.fov * Math.PI) / 180) / 2) * dist;
    const halfW = halfH * cam.aspect;
    this.orthoCamera.left = -halfW;
    this.orthoCamera.right = halfW;
    this.orthoCamera.top = halfH;
    this.orthoCamera.bottom = -halfH;
    this.orthoCamera.updateProjectionMatrix();
  }

  /**
   * The frame loop, on demand: draws only when a frame is due — the camera moved (orbit, glide),
   * something asked for one (invalidate), live values arrived (at most LIVE_FPS times a second), or
   * ANIM_FPS times a second while a machine in view animates.
   */
  private tick(now: number): void {
    if (!this.running) return;
    this.raf = requestAnimationFrame((t) => this.tick(t));
    if (this.cameraMode === '2d') this.syncOrtho();
    if (this.cameraMoved()) this.invalidate();
    if (this.liveDirty && now - this.lastLive >= 1000 / LIVE_FPS - 2) {
      this.liveDirty = false;
      this.lastLive = now;
      this.invalidate();
    }
    if (now - this.lastAnim >= 1000 / ANIM_FPS - 2) {
      const dt = Math.min((now - this.lastAnim) / 1000, 0.1);
      this.lastAnim = now;
      const moving = this.movingInstances();
      for (const instance of moving) instance.advance(dt);
      // The moving parts' shadows are not drawn again: the shadow map stays as it was.
      if (moving.length > 0) this.dirty = true;
      // A new mark pulses, a fault's breathes: drawn at the same pace while it does.
      if (this.marks.animating(now / 1000)) this.dirty = true;
    }
    if (this.dirty) this.renderFrame();
  }

  /** The GLB machines that play their run animation in view, the ANIM_BUDGET nearest to the camera. */
  private movingInstances(): ModelInstance[] {
    const cam = this.activeCamera();
    cam.updateMatrixWorld();
    this.viewProjection.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection);
    const candidates: Candidate<ModelInstance>[] = [];
    for (const m of this.machines) {
      const instance = this.instances.get(m.id);
      if (!instance?.animating || !m.mesh.visible) continue;
      // topY: the top of the model, from the floor.
      this.sphere.center.set(m.mesh.position.x, m.topY / 2, m.mesh.position.z);
      this.sphere.radius = 0.5 * Math.hypot(m.w, m.d, m.topY);
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      candidates.push({ item: instance, distSq: cam.position.distanceToSquared(this.sphere.center) });
    }
    return nearestFirst(candidates, ANIM_BUDGET);
  }

  /** True when the camera's pose, projection or the canvas size changed since the last check. */
  private cameraMoved(): boolean {
    const cam = this.activeCamera();
    const { x, y, z } = cam.position;
    const q = cam.quaternion;
    const parts = [x, y, z, q.x, q.y, q.z, q.w, this.host.clientWidth, this.host.clientHeight, this.cameraMode === '2d' ? 1 : 0];
    if (cam instanceof OrthographicCamera) parts.push(cam.left, cam.top);
    const sig = parts.map((v) => v.toFixed(4)).join();
    if (sig === this.poseSignature) return false;
    this.poseSignature = sig;
    return true;
  }

  /** Draw one frame: the building fade, and — unless only the animations moved — the lights, billboards and tags. */
  private renderFrame(): void {
    this.dirty = false;
    const cam = this.activeCamera();
    const { target } = this.orbit.getPose();
    this.target.set(target[0], target[1], target[2]);
    if (this.fade.update(cam.position, this.target, this.cfg.length / 2, this.cfg.width / 2, this.cfg.height)) {
      this.shadowsDirty = true; // what is faded casts no shadow
    }
    if (this.shadowsDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsDirty = false;
    }
    this.placeFog(cam);
    if (this.layoutDirty) {
      this.layoutDirty = false;
      this.updateAccentLights();
      this.faceBillboards();
      this.labels.update(cam, this.host.clientWidth, this.host.clientHeight);
      this.zoneLabels.update(cam, this.host.clientWidth, this.host.clientHeight);
      this.drawFloor();
    }
    this.placeBoxLines();
    const seconds = performance.now() / 1000;
    if (this.marksDirty) this.refreshMarks(seconds);
    this.marks.setTime(seconds);
    // The occlusion in 3D (perspective camera); the plan (2D) draws straight to the canvas.
    if (this.ao && cam === this.camera) this.ao.render(this.renderer, this.scene, this.camera);
    else this.renderer.render(this.scene, cam);
    if (this.selectedId) {
      const selected = this.machines.find((m) => m.id === this.selectedId);
      this.outline.render(this.renderer, this.scene, cam, selected?.mesh ?? null);
    }
  }

  /**
   * A far, linear fog from the orbit distance, in the horizon's colour: the whole building stays clear
   * (state colours first), only what lies far beyond melts into the sky. The plan (2D, orthographic)
   * has none (its fog pushed out of reach: switching it off would recompile every material).
   */
  private placeFog(cam: PerspectiveCamera | OrthographicCamera): void {
    const fog = this.scene.fog as Fog;
    if (cam !== this.camera) {
      fog.near = 1e8;
      fog.far = 2e8;
      return;
    }
    const distance = cam.position.distanceTo(this.target);
    // Clear as far as the far end of the building from the target (and a margin, the trusses).
    const diagonal = Math.hypot(this.cfg.length, this.cfg.width);
    fog.near = distance + diagonal;
    fog.far = fog.near + Math.max(distance, diagonal) * FOG_DEPTH;
  }

  /** Keep billboard icons screen-aligned: always shown flat (full-face) and
   * upright relative to the camera, whatever the orbit angle. */
  private faceBillboards(): void {
    for (const m of this.machines) {
      if (m.type !== 'billboard') continue;
      const card = m.mesh.getObjectByName(BILLBOARD_CHILD);
      if (!card) continue;
      // card world orientation := camera orientation (cancel the parent's).
      m.mesh.getWorldQuaternion(this.billboardQuat).invert();
      card.quaternion.copy(this.billboardQuat).multiply(this.camera.quaternion);
      card.updateMatrix();
    }
  }

  private readonly onCanvasDown = (e: PointerEvent): void => {
    this.pressed = true;
    this.downX = e.clientX;
    this.downY = e.clientY;
  };

  private readonly onCanvasClick = (e: MouseEvent): void => this.handleCanvasClick(e);


}

/** The size of a model as built, on the floor, and its middle from its origin; a cradle is measured level. */
function nativeSize(model: Object3D): ModelBounds {
  const cradle = model.getObjectByName('mf-tilt');
  const tilt = cradle?.rotation.x ?? 0;
  if (cradle) {
    cradle.rotation.x = 0;
    cradle.updateMatrix();
  }
  const box = new Box3().setFromObject(model);
  if (cradle) {
    cradle.rotation.x = tilt;
    cradle.updateMatrix();
  }
  if (box.isEmpty()) return { w: 1, d: 1, cx: 0, cz: 0, y: 0, h: 1 };
  return boundsOfBox(box);
}

/** The bounds of a box measured in the model as built. */
function boundsOfBox(box: Box3): ModelBounds {
  return {
    w: box.max.x - box.min.x,
    d: box.max.z - box.min.z,
    cx: (box.max.x + box.min.x) / 2,
    cz: (box.max.z + box.min.z) / 2,
    y: box.min.y,
    h: box.max.y - box.min.y
  };
}

function keepPlaceholderOnError(): void {
  // GLB failed to load/parse — keep the placeholder shell.
}
