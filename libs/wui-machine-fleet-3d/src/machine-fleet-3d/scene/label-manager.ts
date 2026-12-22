// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * HTML overlay labels projected from 3D anchors.
 *
 * Each machine has three overlay elements:
 *  - a coloured **dot** pinned slightly above the machine (always shown);
 *  - a **bubble** card (name / state badge / stop cause / KPIs); and
 *  - a thin **leader line** connecting the dot to its bubble.
 *
 * Each bubble sits right above its machine (#55); bubbles are decluttered every frame (a
 * greedy search of the nearest free spot, upward first, then sideways) so they never overlap,
 * and a leader is drawn only for a bubble moved away from its machine, to the edge of the bubble that
 * faces it (leader-end.ts). Far machines collapse to the dot only. In edit mode a bubble can be dragged to
 * a spot of its own and resized (#59) — its box, not its text, which keeps its size; in hover mode a bubble
 * shows only while the pointer is over its machine (#56), also with the machine labels hidden
 * (label-visibility.ts, winccoa-fra-msp-stma#378).
 */
import { Vector3, type Camera } from 'three';
import {
  DEFAULT_STATE_COLOR_MAP,
  DISCONNECTED_LABEL,
  BUILTIN_STATES,
  KPI_TYPE_INFO,
  UNKNOWN_STATE_COLOR,
  BUBBLE_HEIGHT_MAX,
  BUBBLE_HEIGHT_MIN,
  BUBBLE_WIDTH_MAX,
  BUBBLE_WIDTH_MIN,
  formatParamValue,
  isDisconnected,
  shownSlots,
  type DisplaySlot,
  type Kpi,
  type Machine,
  type StateColorKey,
  type StateDef
} from '../types.js';
import { MSG, localize } from '../i18n.js';
import { leaderEnd } from './leader-end.js';
import { labelsActive, labelVisibility } from './label-visibility.js';
import type { PersonalBubble } from '@visuelconcept-winccoa/wui-fleet-core/bubble-prefs.js';

/** What the bubbles need to know about the atelier's states. */
interface StateInfo {
  label(key: string): string;
  running(key: string): boolean;
}

/** Beyond this distance only the dot is shown (no bubble / leader), or beyond
 * BUBBLE_DIST_PER_SPAN times the building's longest side for a larger building, so
 * that its whole view still shows the bubbles. */
const BUBBLE_MAX_DIST = 280;
const BUBBLE_DIST_PER_SPAN = 2;
/** Gap (px) the dot sits below the bubble's bottom edge, and between bubbles. */
const LEADER_LEN = 16;
const DECLUTTER_GAP = 6;
/** A third larger than the first 152 × 40 px bubbles (#59). */
const DEFAULT_BUBBLE_W = 203;
const DEFAULT_BUBBLE_H = 53;
const EDGE_PAD = 2;
/** Half-size (px) of a machine's dot, kept clear of the other bubbles. */
const DOT_R = 7;
/** Candidate spots of a bubble around its own (half-width column steps, row steps up; a
 * negative row is below the machine), cheapest first: up costs less than sideways, below the
 * machine the most — so bubbles stay above their machine whenever there is room. */
const SPOTS: [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let i = -4; i <= 4; i++) for (let j = -3; j <= 5; j++) out.push([i, j]);
  const cost = ([i, j]: [number, number]): number => Math.abs(i) * 1.6 + (j >= 0 ? j : 4 - j * 2);
  return out.sort((a, b) => cost(a) - cost(b));
})();
/** Pointer travel (px) under which a press on a bubble in edit mode is a click, not a drag. */
const CLICK_SLOP_PX = 4;
/** Delay (ms) before a hover-mode bubble hides once the pointer has left it. */
const HOVER_HIDE_MS = 300;
const HIDDEN = 'none';
const STATE_VAR = '--mf-state';
/** Width and height of a bubble sized by hand (the stylesheet's defaults otherwise). */
const WIDTH_VAR = '--mf-bubble-w';
const HEIGHT_VAR = '--mf-bubble-h';
/** CSS class for a numeric/value bubble line (parameters, KPIs, obsolescence). */
const LINE_KPI_CLS = 'mf-label__kpi-line';
/** CSS class of the "à placer" bubble line, and modifier of the dot of such a machine. */
const TO_PLACE_CLS = 'mf-label__to-place';
const DOT_TO_PLACE_CLS = 'mf-dot--to-place';

/** A bubble moved or resized by hand, or back to automatic (null), as the atelier saves it (#59). */
export interface BubblePatch {
  bubbleOffset?: [number, number] | null;
  bubbleSize?: [number, number] | null;
  bubbleScale?: number | null;
}

/**
 * The box of a bubble sized by hand: its `bubbleSize`, else the width of a bubble enlarged before it had one
 * (`bubbleScale`: its text now at the normal size, as high as its lines); null for the default box.
 */
export function bubbleBox(m: Pick<Machine, 'bubbleSize' | 'bubbleScale'>): [number, number | null] | null {
  const size = m.bubbleSize;
  if (Array.isArray(size) && size.length === 2 && size.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)) {
    return [size[0], size[1]];
  }
  const scale = m.bubbleScale ?? 1;
  return Number.isFinite(scale) && scale > 0 && scale !== 1 ? [Math.round(DEFAULT_BUBBLE_W * scale), null] : null;
}

/** Size a bubble's element from its machine: its own box, else the stylesheet's default. */
function applyBubbleSize(el: HTMLElement, m: Pick<Machine, 'bubbleSize' | 'bubbleScale'>): void {
  const box = bubbleBox(m);
  if (box) el.style.setProperty(WIDTH_VAR, `${box[0]}px`);
  else el.style.removeProperty(WIDTH_VAR);
  if (box?.[1]) el.style.setProperty(HEIGHT_VAR, `${box[1]}px`);
  else el.style.removeProperty(HEIGHT_VAR);
}

/** Axis-aligned world footprint of the building (centred at the origin). */
interface BuildingBounds {
  x1: number;
  x2: number;
  z1: number;
  z2: number;
  height: number;
}

interface LabelEntry {
  machine: Machine;
  el: HTMLElement;
  dotEl: HTMLElement;
  leaderEl: HTMLElement;
  nameEl: HTMLElement;
  /** Single ordered container for all visible info lines (order = Affichage tab). */
  linesEl: HTMLElement;
  /** Placed by hand: offset (px) of the bubble's bottom centre from the dot; null = automatic. */
  offset: [number, number] | null;
  /** Where the bubble was last drawn (bottom centre) and its dot, for a drag in edit mode. */
  lastBox?: { cx: number; bottom: number; ax: number; ay: number };
}

interface Placeable {
  entry: LabelEntry;
  ax: number;
  ay: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A bubble line: text + CSS class (by item kind) + optional colour. */
interface BubbleLine {
  text: string;
  cls: string;
  color?: string;
}

/** Ordered, visible bubble lines for a machine (order and visibility = the Affichage tab). */
function buildBubbleLines(m: Machine, states: StateInfo): BubbleLine[] {
  const lines: BubbleLine[] = [];
  for (const slot of shownSlots(m)) {
    if (!slot.inBubble) continue;
    const line = bubbleLineFor(slot, m, states);
    if (line) lines.push(line);
  }
  return lines;
}

function bubbleLineFor(slot: DisplaySlot, m: Machine, states: StateInfo): BubbleLine | null {
  if (slot.kind === 'state') return { text: states.label(m.state), cls: 'mf-label__badge' };
  if (slot.kind === 'stopCause') {
    return !states.running(m.state) && m.stopCauseLabel
      ? { text: m.stopCauseLabel, cls: 'mf-label__cause' }
      : null;
  }
  if (slot.kind === 'workOrder') {
    return m.workOrder != null && m.workOrder !== ''
      ? { text: `OF ${m.workOrder}`, cls: 'mf-label__prod-line' }
      : null;
  }
  if (slot.kind === 'operation') {
    return m.operation != null && m.operation !== ''
      ? { text: `Op. ${m.operation}`, cls: 'mf-label__prod-line' }
      : null;
  }
  if (slot.kind === 'alarmCode') {
    // Shown while the machine is not producing (stop, maintenance…), as the stop cause.
    return !states.running(m.state) && m.alarmCode != null && m.alarmCode !== ''
      ? { text: `${localize(MSG.view.alarmCode)} ${m.alarmCode}`, cls: 'mf-label__cause' }
      : null;
  }
  if (slot.kind === 'param') {
    // Label – value, as the other lines (a bare value says nothing once several are shown).
    const text = formatKpi(slot.param);
    return text ? { text: `${slot.label} ${text}`, cls: LINE_KPI_CLS } : null;
  }
  if (slot.kind === 'obsolescence') {
    // Composite ALI risk score (0–100) + level, resolved from the linked asset.
    if (m.aliRiskScore == null) return null;
    const label = m.aliRiskLabel ? ` · ${m.aliRiskLabel}` : '';
    return { text: `Obs. ${m.aliRiskScore}${label}`, cls: LINE_KPI_CLS, color: m.aliRiskColor };
  }
  // kind === 'kpi' (server-computed value).
  const kpi = slot.kpi;
  const v = kpi ? (m.kpiCalcValues ?? {})[kpi.id] : undefined;
  if (!kpi || v == null) return null;
  const num = formatParamValue(v);
  return {
    text: `${slot.label} ${num} ${KPI_TYPE_INFO[kpi.type].unit}`,
    cls: LINE_KPI_CLS,
    color: (m.kpiCalcColors ?? {})[kpi.id]
  };
}

function formatKpi(kpi: Kpi | undefined): string {
  if (!kpi || kpi.value == null) return '';
  const num = formatParamValue(kpi.value, kpi.decimals);
  return kpi.unit ? `${num} ${kpi.unit}` : num;
}

function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 1;
}

function rectsOverlap(a: Rect, b: Rect, gap: number): boolean {
  return !(
    a.x + a.w + gap < b.x ||
    b.x + b.w + gap < a.x ||
    a.y + a.h + gap < b.y ||
    b.y + b.h + gap < a.y
  );
}

export class LabelManager {
  private entries: LabelEntry[] = [];
  private enabled = true;
  private alertOnly = false;
  /** Machines left out by the filter bar: no bubble, no dot. */
  private filteredOut: ReadonlySet<string> = new Set();
  private readonly anchor = new Vector3();
  private buildingBounds: BuildingBounds | null = null;
  /** State/overlay colours (from the atelier's mapping), with defaults. */
  private stateColors: Record<StateColorKey, string> = DEFAULT_STATE_COLOR_MAP;
  /** States of the atelier (labels, producing ones), built-in four until told otherwise. */
  private stateDefs: StateDef[] = BUILTIN_STATES;
  private readonly states: StateInfo = {
    label: (key) => this.stateDefs.find((s) => s.key === key)?.label ?? key,
    running: (key) => this.stateDefs.find((s) => s.key === key)?.running ?? key === 'ok'
  };

  /** Asks the scene for a frame when the bubbles change on their own (a delayed hide); the scene renders on demand. */
  onRedraw: (() => void) | null = null;

  /** Fired when the pointer enters a machine's bubble or dot (its id), and leaves it (null). */
  onHover: ((id: string | null) => void) | null = null;
  /**
   * A bubble was moved or resized by hand; `null` = back to automatic (#59). `personal`: outside edit mode, the
   * viewer's own bubble (winccoa-fra-msp-stma#400), not the atelier's.
   */
  onBubbleEdit: ((id: string, patch: BubblePatch, personal: boolean) => void) | null = null;

  private editMode = false;
  /** The viewer's own bubbles by machine id (#400), shown instead of the atelier's outside edit mode. */
  private personal = new Map<string, PersonalBubble>();
  /** Outside edit mode, the viewer may move and resize their own bubbles (#400; not in a display-only view). */
  private personalEdits = false;
  /** Fired on a double click on a machine's bubble or dot, outside edit mode. */
  onDoubleClick: ((id: string) => void) | null = null;
  /** Hover mode (#56): a bubble shows only for the machine under the pointer. */
  private hoverMode = false;
  /** The machine under the pointer on the canvas (its 3D model and a margin around it). */
  private hoveredId: string | null = null;
  /** The machine whose dot or bubble the pointer is over, kept a moment after it leaves. */
  private overId: string | null = null;
  private overTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly overlay: HTMLElement,
    private readonly onSelect: (id: string) => void
  ) {}

  /** Set the state/overlay colour map (dot, leader, bubble accent). */
  setStateColors(colors: Record<StateColorKey, string>): void {
    this.stateColors = colors;
  }

  /** Set the atelier's states (bubble state label, stop cause shown outside producing states, alert-only filter). */
  setStateDefs(defs: StateDef[]): void {
    this.stateDefs = defs;
  }

  setMachines(machines: Machine[]): void {
    this.clearEntries();
    for (const machine of machines) {
      if (machine.suppressLabel) continue;
      // Hidden until a frame places it: labels and hover mode off, no frame does, and a rebuilt bubble (an atelier
      // saved, a marker added) stayed in the top-left corner, empty (winccoa-fra-msp-stma#379).
      const entry = this.createEntry(machine);
      this.hideEntry(entry);
      this.entries.push(entry);
    }
  }

  /** One machine rebuilt (its settings changed): its bubble anew, the others untouched. */
  replaceMachine(machine: Machine): void {
    const i = this.entries.findIndex((e) => e.machine.id === machine.id);
    if (i >= 0) {
      this.removeEntry(this.entries[i]);
      this.entries.splice(i, 1);
    }
    if (machine.suppressLabel) return;
    const entry = this.createEntry(machine);
    this.hideEntry(entry);
    this.entries.push(entry);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.hideAll();
  }

  setAlertOnly(on: boolean): void {
    this.alertOnly = on;
  }

  /** Edit mode: bubbles can be dragged and resized (#59), and all show in hover mode. */
  setEditMode(on: boolean): void {
    this.editMode = on;
    for (const e of this.entries) {
      e.el.classList.toggle('mf-label--editable', on);
      this.applyBubble(e);
    }
  }

  /**
   * The viewer's own bubbles (winccoa-fra-msp-stma#400): shown instead of the atelier's outside edit mode, where
   * `editable` lets them move and resize them; in edit mode, the atelier's bubbles, common to all, are shown.
   */
  setPersonalBubbles(bubbles: Readonly<Record<string, PersonalBubble>>, editable: boolean): void {
    this.personal = new Map(Object.entries(bubbles));
    this.personalEdits = editable;
    for (const e of this.entries) this.applyBubble(e);
  }

  /** The viewer's own bubble of an entry's machine, when it is shown: outside edit mode only. */
  private personalOf(entry: LabelEntry): PersonalBubble | undefined {
    return this.editMode ? undefined : this.personal.get(entry.machine.id);
  }

  /** The bubble as shown (#400): in edit mode the atelier's; otherwise the viewer's own, part by part, where they set one. */
  private applyBubble(entry: LabelEntry): void {
    const own = this.personalOf(entry);
    entry.offset = own?.offset ?? entry.machine.bubbleOffset ?? null;
    applyBubbleSize(entry.el, own?.size ? { bubbleSize: own.size } : entry.machine);
    entry.el.classList.toggle('mf-label--manual', this.isCustom(entry));
    entry.el.classList.toggle('mf-label--personal', !this.editMode && this.personalEdits);
    entry.el.classList.toggle('mf-label--own', own !== undefined);
    const reset = entry.el.querySelector<HTMLElement>('.mf-label__reset');
    if (reset) reset.title = localize(this.editMode ? MSG.bubble.reset : MSG.bubble.resetOwn);
  }

  setHoverMode(on: boolean): void {
    this.hoverMode = on;
    // Labels hidden: leaving hover mode hides the last hovered machine, the layout no longer runs.
    if (!labelsActive(this.enabled, on)) this.hideAll();
  }

  /** The machine under the pointer on the canvas (hover mode), or null. */
  setHovered(id: string | null): void {
    this.hoveredId = id;
  }

  setFilteredOut(ids: ReadonlySet<string>): void {
    this.filteredOut = ids;
    for (const entry of this.entries) if (ids.has(entry.machine.id)) this.hideEntry(entry);
  }

  /** Building footprint used to keep bubbles outside its projected silhouette. */
  setBuildingBounds(bounds: BuildingBounds): void {
    this.buildingBounds = bounds;
  }

  update(camera: Camera, width: number, height: number): void {
    if (!labelsActive(this.enabled, this.hoverMode)) return;
    // Pass 1: project anchors, paint dots, fill bubble content.
    const placeable: Placeable[] = [];
    for (const entry of this.entries) {
      const place = this.updateAnchor(entry, camera, width, height);
      if (place) placeable.push(place);
    }
    // Pass 2: each bubble above its machine, decluttered, then the leaders.
    this.placeBubbles(placeable, width, height);
  }

  dispose(): void {
    clearTimeout(this.overTimer);
    this.clearEntries();
  }

  private createEntry(machine: Machine): LabelEntry {
    const onPick = (e: Event): void => {
      e.stopPropagation();
      this.onSelect(machine.id);
    };
    const leaderEl = document.createElement('div');
    leaderEl.className = 'mf-leader';
    // Emphasise the leader line while the cursor is over this machine's dot or
    // bubble, so the dot↔bubble association is unambiguous when bubbles stack.
    const onEnter = (): void => {
      leaderEl.classList.add('mf-leader--hover');
      clearTimeout(this.overTimer);
      this.overId = machine.id;
      this.onHover?.(machine.id);
    };
    const onLeave = (): void => {
      leaderEl.classList.remove('mf-leader--hover');
      // Hover mode: the bubble stays a moment, so the pointer can go from the machine onto it.
      clearTimeout(this.overTimer);
      this.overTimer = setTimeout(() => {
        if (this.overId === machine.id) this.overId = null;
        this.onRedraw?.();
      }, HOVER_HIDE_MS);
      this.onHover?.(null);
    };
    const dotEl = document.createElement('div');
    dotEl.className = 'mf-dot';
    const onDouble = (): void => {
      if (!this.editMode) this.onDoubleClick?.(machine.id);
    };
    dotEl.addEventListener('pointerdown', onPick);
    dotEl.addEventListener('dblclick', onDouble);
    dotEl.addEventListener('pointerenter', onEnter);
    dotEl.addEventListener('pointerleave', onLeave);
    const el = document.createElement('div');
    el.className = this.editMode ? 'mf-label mf-label--editable' : 'mf-label';
    applyBubbleSize(el, machine);
    el.addEventListener('dblclick', onDouble);
    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointerleave', onLeave);
    const nameEl = document.createElement('div');
    nameEl.className = 'mf-label__name';
    nameEl.textContent = machine.name;
    const linesEl = document.createElement('div');
    linesEl.className = 'mf-label__lines';
    const resizeEl = document.createElement('div');
    resizeEl.className = 'mf-label__resize';
    resizeEl.title = localize(MSG.bubble.resize);
    const resetEl = document.createElement('button');
    resetEl.className = 'mf-label__reset';
    resetEl.textContent = '↺';
    resetEl.title = localize(MSG.bubble.reset);
    el.append(nameEl, linesEl, resizeEl, resetEl);
    this.overlay.append(leaderEl, dotEl, el);
    const entry: LabelEntry = { machine, el, dotEl, leaderEl, nameEl, linesEl, offset: machine.bubbleOffset ?? null };
    this.applyBubble(entry);
    // Edit mode: the atelier's bubble; outside it, the viewer's own (#400) — a click without moving selects either way.
    el.addEventListener('pointerdown', (e) => (this.editMode || this.personalEdits ? this.dragBubble(entry, e) : onPick(e)));
    resizeEl.addEventListener('pointerdown', (e) => this.resizeBubble(entry, e));
    resetEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    for (const handle of [resizeEl, resetEl]) handle.addEventListener('dblclick', (e) => e.stopPropagation());
    resetEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.editMode) {
        // The viewer's own bubble dropped: the atelier's shows again (#400).
        this.personal.delete(machine.id);
        this.applyBubble(entry);
        this.onBubbleEdit?.(machine.id, { bubbleOffset: null, bubbleSize: null }, true);
        return;
      }
      entry.offset = null;
      delete machine.bubbleOffset;
      delete machine.bubbleScale;
      delete machine.bubbleSize;
      this.applyBubble(entry);
      this.onBubbleEdit?.(machine.id, { bubbleOffset: null, bubbleScale: null, bubbleSize: null }, false);
    });
    return entry;
  }

  private isCustom(entry: LabelEntry): boolean {
    const own = this.personalOf(entry);
    return entry.offset !== null || (own?.size ? own.size : bubbleBox(entry.machine)) !== null;
  }

  /** A bubble moved or resized: the atelier's in edit mode, else the viewer's own (#400), kept here and told. */
  private bubbleEdited(entry: LabelEntry, patch: { bubbleOffset?: [number, number]; bubbleSize?: [number, number] }): void {
    if (this.editMode) {
      if (patch.bubbleOffset) entry.machine.bubbleOffset = patch.bubbleOffset;
      if (patch.bubbleSize) {
        entry.machine.bubbleSize = patch.bubbleSize;
        delete entry.machine.bubbleScale;
      }
      this.applyBubble(entry);
      this.onBubbleEdit?.(entry.machine.id, patch.bubbleSize ? { ...patch, bubbleScale: null } : patch, false);
      return;
    }
    const own = { ...this.personal.get(entry.machine.id) };
    if (patch.bubbleOffset) own.offset = patch.bubbleOffset;
    if (patch.bubbleSize) own.size = patch.bubbleSize;
    this.personal.set(entry.machine.id, own);
    this.applyBubble(entry);
    this.onBubbleEdit?.(entry.machine.id, patch, true);
  }

  /** Edit mode: drag a bubble to a spot of its own (offset from its dot, kept at any zoom). */
  private dragBubble(entry: LabelEntry, down: PointerEvent): void {
    if (down.button !== 0) return;
    down.stopPropagation();
    down.preventDefault();
    const start = entry.lastBox;
    if (!start) return;
    let moved = false;
    const move = (e: PointerEvent): void => {
      const dx = e.clientX - down.clientX;
      const dy = e.clientY - down.clientY;
      if (!moved && Math.hypot(dx, dy) < CLICK_SLOP_PX) return;
      moved = true;
      // Offset of the bubble's bottom centre from the dot.
      entry.offset = [Math.round(start.cx + dx - start.ax), Math.round(start.bottom + dy - start.ay)];
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (!moved) {
        this.onSelect(entry.machine.id);
        return;
      }
      if (entry.offset) this.bubbleEdited(entry, { bubbleOffset: entry.offset });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  /**
   * Edit mode: the corner handle resizes the bubble's box — dragging right widens it, down makes it higher —
   * while its text keeps its size: a larger box shows the lines it cut off, a smaller one hides some (winccoa-fra-msp-stma#371).
   */
  private resizeBubble(entry: LabelEntry, down: PointerEvent): void {
    if (down.button !== 0 || (!this.editMode && !this.personalEdits)) return;
    down.stopPropagation();
    down.preventDefault();
    const startW = entry.el.offsetWidth || DEFAULT_BUBBLE_W;
    const startH = entry.el.offsetHeight || DEFAULT_BUBBLE_H;
    let size: [number, number] = [startW, startH];
    const move = (e: PointerEvent): void => {
      size = [
        Math.round(Math.min(BUBBLE_WIDTH_MAX, Math.max(BUBBLE_WIDTH_MIN, startW + e.clientX - down.clientX))),
        Math.round(Math.min(BUBBLE_HEIGHT_MAX, Math.max(BUBBLE_HEIGHT_MIN, startH + e.clientY - down.clientY)))
      ];
      entry.el.style.setProperty(WIDTH_VAR, `${size[0]}px`);
      entry.el.style.setProperty(HEIGHT_VAR, `${size[1]}px`);
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (size[0] === startW && size[1] === startH) return;
      this.bubbleEdited(entry, { bubbleSize: size });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  /** Project the anchor, place + colour the dot, fill the bubble. Returns a
   * placeable when the bubble should be shown, else null (dot only / hidden). */
  private updateAnchor(
    entry: LabelEntry,
    camera: Camera,
    width: number,
    height: number
  ): Placeable | null {
    const { machine, el, dotEl, leaderEl } = entry;
    if (
      this.filteredOut.has(machine.id) ||
      (this.alertOnly && this.states.running(machine.state))
    ) {
      this.hideEntry(entry);
      return null;
    }
    this.anchor.set(machine.mesh.position.x, machine.topY, machine.mesh.position.z);
    const dist = camera.position.distanceTo(this.anchor);
    const projected = this.anchor.clone().project(camera);
    // Hide entirely when the anchor is behind the camera or outside the view
    // frustum, rather than clamping the bubble into a screen corner.
    if (projected.z > 1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) {
      this.hideEntry(entry);
      return null;
    }
    const ax = (projected.x * 0.5 + 0.5) * width;
    const ay = (-projected.y * 0.5 + 0.5) * height;
    const offline = isDisconnected(machine);
    const color = this.stateColors[offline ? 'disconnected' : machine.state] ?? UNKNOWN_STATE_COLOR;
    el.style.setProperty(STATE_VAR, color);
    dotEl.style.setProperty(STATE_VAR, color);
    leaderEl.style.setProperty(STATE_VAR, color);

    // Labels shown: the dot always is (within the view frustum); hidden, only the hovered machine's in hover mode
    // (#378). A machine "à placer" is said on the dot too (ring + tooltip + accessible name), for when its bubble is
    // collapsed or hidden.
    const hovered = machine.id === this.hoveredId || machine.id === this.overId;
    const shown = labelVisibility({ labels: this.enabled, hoverMode: this.hoverMode, editMode: this.editMode, hovered });
    if (!shown.dot) {
      this.hideEntry(entry);
      return null;
    }
    this.markToPlace(entry);
    dotEl.style.display = 'block';
    dotEl.style.transform = `translate(-50%, -50%) translate(${ax}px, ${ay}px)`;

    // Hover mode (outside edit mode): only the machine under the pointer, at any distance.
    if (!shown.bubble) {
      el.style.display = HIDDEN;
      leaderEl.style.display = HIDDEN;
      return null;
    }
    // The hovered machine's bubble shows at any distance; the others (labels shown) only near enough.
    const onlyHovered = this.hoverMode && (!this.editMode || !this.enabled);
    if (!onlyHovered && dist > this.bubbleMaxDist()) {
      el.style.display = HIDDEN;
      leaderEl.style.display = HIDDEN;
      return null;
    }

    el.style.display = 'flex';
    // Offline shows only the disconnected badge; otherwise the ordered, visible
    // info lines (state / production / params / KPIs) per the Affichage config.
    const lines = offline
      ? [{ text: DISCONNECTED_LABEL, cls: 'mf-label__badge' }]
      : buildBubbleLines(machine, this.states);
    // "À placer" heads the bubble, as text (not only a colour), whatever the configuration.
    if (machine.toPlace) lines.unshift({ text: localize(MSG.toPlace.label), cls: TO_PLACE_CLS });
    this.renderLines(entry.linesEl, lines);
    return { entry, ax, ay };
  }

  /** Camera distance beyond which only the dots are shown, by the building's size. */
  private bubbleMaxDist(): number {
    const b = this.buildingBounds;
    if (!b) return BUBBLE_MAX_DIST;
    return Math.max(BUBBLE_MAX_DIST, BUBBLE_DIST_PER_SPAN * Math.max(b.x2 - b.x1, b.z2 - b.z1));
  }

  /** Mark (or unmark) the dot of a machine "à placer": ring, tooltip and accessible name. */
  private markToPlace({ machine, dotEl }: LabelEntry): void {
    const on = machine.toPlace === true;
    if (dotEl.classList.contains(DOT_TO_PLACE_CLS) === on) return;
    dotEl.classList.toggle(DOT_TO_PLACE_CLS, on);
    if (on) {
      const text = `${machine.name} — ${localize(MSG.toPlace.label)} : ${localize(MSG.toPlace.hint)}`;
      dotEl.title = text;
      dotEl.setAttribute('aria-label', text);
    } else {
      dotEl.removeAttribute('title');
      dotEl.removeAttribute('aria-label');
    }
  }

  /** Render one element per bubble line (class + text + colour), reusing existing
   * children to avoid rebuilding the DOM on every frame. */
  private renderLines(el: HTMLElement, lines: BubbleLine[]): void {
    while (el.childElementCount > lines.length) el.lastElementChild?.remove();
    while (el.childElementCount < lines.length) el.append(document.createElement('div'));
    for (const [i, line] of lines.entries()) {
      const child = el.children[i] as HTMLElement;
      child.className = line.cls;
      child.textContent = line.text;
      child.style.color = line.color ?? '';
    }
  }

  /**
   * Each bubble right above its machine (#55). Bubbles placed by hand go first, at their own
   * spot; then, nearest machines first (lowest on screen), each takes the cheapest free spot
   * around its own: straight above, else higher, else sideways (SPOTS). A leader joins the dot
   * to a bubble moved away from its machine.
   */
  private placeBubbles(placeable: Placeable[], width: number, height: number): void {
    // The machines' dots are obstacles too: a bubble does not hide another machine's dot.
    const dots: Rect[] = placeable.map((p) => ({ x: p.ax - DOT_R, y: p.ay - DOT_R, w: 2 * DOT_R, h: 2 * DOT_R }));
    const placed: Rect[] = [...dots];
    const auto: Placeable[] = [];
    for (const item of placeable) {
      const off = item.entry.offset;
      if (!off) {
        auto.push(item);
        continue;
      }
      const { w, h } = this.size(item.entry);
      const r = this.clampRect(item.ax + off[0] - w / 2, item.ay + off[1] - h, w, h, width, height);
      placed.push(r);
      this.setBox(item, r, true);
    }
    auto.sort((a, b) => b.ay - a.ay);
    for (const item of auto) {
      const { w, h } = this.size(item.entry);
      const x0 = item.ax - w / 2;
      const y0 = item.ay - LEADER_LEN - h;
      // The first free spot; none free (a crowded view): the one the others cover the least.
      let best: Rect | null = null;
      let bestCover = Infinity;
      for (const [i, j] of SPOTS) {
        const r = this.clampRect(x0 + i * (w / 2 + DECLUTTER_GAP), y0 - j * (h + DECLUTTER_GAP), w, h, width, height);
        let cover = 0;
        for (const p of placed) if (rectsOverlap(r, p, DECLUTTER_GAP)) cover += overlapArea(r, p);
        if (cover === 0) {
          best = r;
          break;
        }
        if (cover < bestCover) {
          bestCover = cover;
          best = r;
        }
      }
      const r = best ?? this.clampRect(x0, y0, w, h, width, height);
      placed.push(r);
      this.setBox(item, r, r.x !== x0 || r.y !== y0);
    }
  }

  private size(entry: LabelEntry): { w: number; h: number } {
    const box = bubbleBox(entry.machine);
    return {
      w: entry.el.offsetWidth || box?.[0] || DEFAULT_BUBBLE_W,
      h: entry.el.offsetHeight || box?.[1] || DEFAULT_BUBBLE_H
    };
  }

  // eslint-disable-next-line max-params -- a rect and the viewport it is kept in
  private clampRect(x: number, y: number, w: number, h: number, width: number, height: number): Rect {
    return {
      x: Math.max(EDGE_PAD, Math.min(x, width - w - EDGE_PAD)),
      y: Math.max(EDGE_PAD, Math.min(y, height - h - EDGE_PAD)),
      w,
      h
    };
  }

  /** Put the bubble at `r`; when `moved` away, a leader from the dot to the edge of the bubble that faces it. */
  private setBox(item: Placeable, r: Rect, moved: boolean): void {
    const { entry, ax, ay } = item;
    entry.el.style.transform = `translate(${r.x}px, ${r.y}px)`;
    entry.lastBox = { cx: r.x + r.w / 2, bottom: r.y + r.h, ax, ay };
    const end = moved ? leaderEnd(r, ax, ay) : null;
    if (end) this.drawLeader(entry, ax, ay, end[0], end[1]);
    else entry.leaderEl.style.display = HIDDEN;
  }

  private drawLeader(entry: LabelEntry, sx: number, sy: number, ex: number, ey: number): void {
    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    entry.leaderEl.style.display = 'block';
    entry.leaderEl.style.width = `${len}px`;
    entry.leaderEl.style.transform = `translate(${sx}px, ${sy}px) rotate(${angle}rad)`;
  }

  private hideEntry(entry: LabelEntry): void {
    for (const el of [entry.el, entry.dotEl, entry.leaderEl]) el.style.display = HIDDEN;
  }

  private hideAll(): void {
    for (const e of this.entries) this.hideEntry(e);
  }

  private clearEntries(): void {
    for (const e of this.entries) this.removeEntry(e);
    this.entries = [];
  }

  private removeEntry(e: LabelEntry): void {
    e.el.remove();
    e.dotEl.remove();
    e.leaderEl.remove();
  }
}
