// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The pointer in edit mode: symbols dragged one by one or together, selected by a click or a rectangle, placed from
 * the panel's tray; zones drawn, moved with what stands in them, resized. On the grid, unless Alt is held. The scene
 * controller gives the floor and the symbols (`LayoutHost`); what a gesture changed is told once it ends
 * (`LayoutEvents`), Escape or a lost pointer puts everything back.
 */
import { zoneOf } from '@visuelconcept-winccoa/wui-fleet-core/zones.js';
import type { Zone } from '../types.js';
import { rectHolds, snapRect, type FloorRect, type LayoutGrid } from '../layout/geometry.js';
import { drawnZone, movedZone, resizedZone, zoneFits, zonePartAt, type ZoneBox, type ZonePart } from '../layout/zone-edit.js';

/** What the pointer does: select and move in any view, lay out on the grid, or edit the zones. */
export type EditTool = 'select' | 'layout' | 'zones';

export interface FloorPoint {
  x: number;
  z: number;
}

/** A symbol of the scene as the layout sees it. */
export interface LaidSymbol {
  id: string;
  rect: FloorRect;
  /** Its position in the atelier (its rectangle's centre, but for a symbol without a footprint). */
  at: FloorPoint;
  toPlace: boolean;
  /** Seen in the scene: neither hidden, nor filtered out, nor waiting in the tray. */
  shown: boolean;
}

export interface LayoutHost {
  canvas: HTMLCanvasElement;
  /** The point of the floor under the pointer, at a height; null when it looks above the horizon. */
  floorAt(e: MouseEvent, height?: number): FloorPoint | null;
  machineAt(e: MouseEvent): string | undefined;
  /** Metres one pixel shows. */
  pixel(): number;
  symbols(): LaidSymbol[];
  /** Move a symbol's rectangle there; its new position in the atelier. */
  moveTo(id: string, centre: FloorPoint): FloorPoint;
  /** Height of a symbol over the floor. */
  heightOf(id: string): number;
  /** What is drawn on the floor changed (`moved`: symbols too). */
  redraw(moved: boolean): void;
}

export type SymbolMoves = Map<string, FloorPoint>;

export interface LayoutEvents {
  /** A symbol clicked; `add`: Ctrl or Shift held, it joins or leaves the selection. */
  onPick(id: string, add: boolean): void;
  /** Symbols held by a selection rectangle. */
  onArea(ids: string[]): void;
  onMoved(moves: SymbolMoves): void;
  onZonePick(id: string | null): void;
  onZoneDrawn(box: ZoneBox): void;
  onZoneEdited(zone: Zone, moves: SymbolMoves): void;
  /** A zone left where it was: it would have stood over another one. */
  onZoneRefused(): void;
}

/** Pointer travel (px) under which a press is a click. */
const CLICK_SLOP_PX = 5;
/** How near an edge of a zone the pointer takes it (px). */
const EDGE_PX = 8;

const CURSORS: Record<ZonePart, string> = {
  body: 'move', n: 'ns-resize', s: 'ns-resize', w: 'ew-resize', e: 'ew-resize',
  nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize'
};

/** The symbols carried by a gesture, with their rectangle and position before it. */
type Carried = { id: string; rect: FloorRect; at: FloorPoint }[];

type Gesture =
  | { kind: 'symbols'; id: string; carried: Carried; from: FloorPoint; height: number; tray: boolean; add: boolean }
  | { kind: 'area'; from: FloorPoint; add: boolean }
  | { kind: 'draw'; from: FloorPoint }
  | { kind: 'zone'; zone: Zone; part: ZonePart; from: FloorPoint; carried: Carried };

export class LayoutTool {
  events: LayoutEvents | null = null;
  tool: EditTool = 'select';
  snap = true;
  grid: LayoutGrid;
  zones: readonly Zone[] = [];
  zoneId: string | null = null;
  selection: ReadonlySet<string> = new Set();
  /** The rectangle being drawn (zone or selection). */
  draft: ZoneBox | null = null;
  /** What is held stands over another zone. */
  refused = false;

  private enabled = false;
  private gesture: Gesture | null = null;
  private moved = false;
  private downX = 0;
  private downY = 0;
  private moves: SymbolMoves = new Map();
  /** The zone as the gesture has it. */
  private held: Zone | null = null;

  constructor(
    private readonly host: LayoutHost,
    grid: LayoutGrid
  ) {
    this.grid = grid;
    // Capture phase: a symbol or a zone taken pre-empts the camera.
    host.canvas.addEventListener('pointerdown', this.onDown, { capture: true });
    host.canvas.addEventListener('pointermove', this.onHover);
  }

  dispose(): void {
    this.cancel();
    this.host.canvas.removeEventListener('pointerdown', this.onDown, { capture: true });
    this.host.canvas.removeEventListener('pointermove', this.onHover);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.cancel();
    this.host.canvas.style.cursor = on ? this.idleCursor() : '';
  }

  setTool(tool: EditTool): void {
    this.cancel();
    this.tool = tool;
    if (this.enabled) this.host.canvas.style.cursor = this.idleCursor();
  }

  /** Symbols are being carried: the grid shows whatever the tool. */
  get carrying(): boolean {
    return this.moved && (this.gesture?.kind === 'symbols' || this.gesture?.kind === 'zone');
  }

  /** The zones as they are shown: the one held where the gesture has it. */
  shownZones(): Zone[] {
    const held = this.held;
    return this.zones.map((k) => (held && k.id === held.id ? held : k));
  }

  /** A symbol taken in the panel's tray: it follows the pointer once over the floor. */
  takeFromTray(id: string, e: PointerEvent): void {
    const symbol = this.host.symbols().find((s) => s.id === id);
    if (!this.enabled || !symbol || e.button !== 0) return;
    this.begin(e, {
      kind: 'symbols', id, carried: [symbol], from: { x: symbol.rect.x, z: symbol.rect.z },
      height: this.host.heightOf(id), tray: true, add: false
    });
  }

  private idleCursor(): string {
    return this.tool === 'zones' ? 'crosshair' : 'move';
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (!this.enabled || e.button !== 0 || this.gesture) return;
    const gesture = this.tool === 'zones' ? this.takeZone(e) : this.takeSymbols(e);
    if (!gesture) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    // Its default prevented, the press no longer gives the canvas the keyboard.
    this.host.canvas.focus({ preventScroll: true });
    this.begin(e, gesture);
  };

  private begin(e: PointerEvent, gesture: Gesture): void {
    this.gesture = gesture;
    this.moved = false;
    this.moves = new Map();
    this.held = null;
    this.downX = e.clientX;
    this.downY = e.clientY;
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('keydown', this.onKey, { capture: true });
  }

  private takeSymbols(e: PointerEvent): Gesture | null {
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    const floor = this.host.floorAt(e);
    const symbols = this.host.symbols();
    // Laid out on the plan, a symbol is taken by its whole rectangle, not only by its model.
    const id =
      this.host.machineAt(e) ??
      (this.tool === 'layout' && floor ? symbols.find((s) => s.shown && !s.toPlace && rectHolds(s.rect, floor.x, floor.z))?.id : undefined);
    if (!id) return e.shiftKey && floor ? { kind: 'area', from: floor, add } : null;
    const height = this.host.heightOf(id);
    const from = this.host.floorAt(e, height);
    if (!from) return null;
    const group = this.selection.has(id) ? symbols.filter((s) => this.selection.has(s.id)) : symbols.filter((s) => s.id === id);
    return { kind: 'symbols', id, carried: group, from, height, tray: false, add };
  }

  private takeZone(e: PointerEvent): Gesture | null {
    const from = this.host.floorAt(e);
    if (!from) return null;
    const hit = this.zoneUnder(from);
    if (!hit) return { kind: 'draw', from };
    // Resized, a zone leaves the machines where they are; moved, it takes them along.
    const carried = hit.part === 'body' ? this.host.symbols().filter((s) => !s.toPlace && zoneOf(s.at, [hit.zone])) : [];
    return { kind: 'zone', ...hit, from, carried };
  }

  /** The zone under a point, the selected one first: its edges are the ones shown. */
  private zoneUnder(p: FloorPoint): { zone: Zone; part: ZonePart } | null {
    const reach = this.host.pixel() * EDGE_PX;
    const order = [...this.zones].sort((a, b) => Number(b.id === this.zoneId) - Number(a.id === this.zoneId));
    for (const zone of order) {
      // An edge is taken from outside too, but only of the selected zone: beside another, a new one is drawn.
      const part = zonePartAt(zone, p.x, p.z, reach);
      const inside = p.x >= zone.x && p.x <= zone.x + zone.w && p.z >= zone.z && p.z <= zone.z + zone.d;
      if (part && (inside || zone.id === this.zoneId)) return { zone, part };
    }
    return null;
  }

  private readonly onHover = (e: PointerEvent): void => {
    if (!this.enabled || this.tool !== 'zones' || this.gesture) return;
    const p = this.host.floorAt(e);
    const hit = p && this.zoneUnder(p);
    this.host.canvas.style.cursor = hit ? CURSORS[hit.part] : this.idleCursor();
  };

  private readonly onMove = (e: PointerEvent): void => {
    const g = this.gesture;
    if (!g) return;
    // A click that trembles selects, it does not move.
    if (!this.moved && Math.hypot(e.clientX - this.downX, e.clientY - this.downY) <= CLICK_SLOP_PX) return;
    const p = this.host.floorAt(e, g.kind === 'symbols' ? g.height : 0);
    if (!p) return;
    this.moved = true;
    const grid = this.snap && !e.altKey ? this.grid : null;
    if (g.kind === 'symbols') this.carrySymbols(g, p, grid);
    else if (g.kind === 'zone') this.carryZone(g, p, grid);
    else {
      this.draft = drawnZone(g.from, p, g.kind === 'draw' ? grid : null);
      this.refused = g.kind === 'draw' && !zoneFits(this.draft, null, this.zones);
      this.host.redraw(false);
    }
  };

  /** The symbols follow the pointer: the one held is set on the grid, the others keep their place around it. */
  private carrySymbols(g: Extract<Gesture, { kind: 'symbols' }>, p: FloorPoint, grid: LayoutGrid | null): void {
    const held = g.carried.find((c) => c.id === g.id);
    if (!held) return;
    const free = { ...held.rect, x: held.rect.x + p.x - g.from.x, z: held.rect.z + p.z - g.from.z };
    const to = grid ? snapRect(free, grid) : free;
    this.shift(g.carried, to.x - held.rect.x, to.z - held.rect.z);
    this.host.redraw(true);
  }

  private carryZone(g: Extract<Gesture, { kind: 'zone' }>, p: FloorPoint, grid: LayoutGrid | null): void {
    this.held =
      g.part === 'body' ? movedZone(g.zone, p.x - g.from.x, p.z - g.from.z, grid) : resizedZone(g.zone, g.part, p, grid);
    this.refused = !zoneFits(this.held, g.zone.id, this.zones);
    this.shift(g.carried, this.held.x - g.zone.x, this.held.z - g.zone.z);
    this.host.redraw(g.carried.length > 0);
  }

  private shift(carried: Carried, dx: number, dz: number): void {
    for (const c of carried) this.moves.set(c.id, this.host.moveTo(c.id, { x: c.rect.x + dx, z: c.rect.z + dz }));
  }

  private readonly onUp = (e: PointerEvent): void => {
    const g = this.gesture;
    if (!g) return;
    const { moved, moves, held, draft, refused } = this;
    // Let go over the panel or outside the view, a symbol of the tray goes back to it.
    if (g.kind === 'symbols' && g.tray && moved && !this.overView(e)) {
      this.cancel();
      return;
    }
    if (refused) {
      this.cancel();
      this.events?.onZoneRefused();
      return;
    }
    this.end();
    this.host.redraw(false);
    if (g.kind === 'symbols') {
      if (moved) this.events?.onMoved(moves);
      else this.events?.onPick(g.id, g.add);
    } else if (g.kind === 'zone') {
      if (moved && held) this.events?.onZoneEdited(held, moves);
      else this.events?.onZonePick(g.zone.id);
    } else if (g.kind === 'draw') {
      if (moved && draft) this.events?.onZoneDrawn(draft);
      else this.events?.onZonePick(null);
    } else if (moved && draft) {
      const { x, z, w, d } = draft;
      const box: FloorRect = { x: x + w / 2, z: z + d / 2, w, d, angle: 0 };
      const ids = this.host.symbols().filter((s) => s.shown && rectHolds(box, s.rect.x, s.rect.z)).map((s) => s.id);
      this.events?.onArea(ids);
    }
  };

  /** Whether the pointer is over the scene itself (its canvas or what is laid over it), not over the edit panel. */
  private overView(e: PointerEvent): boolean {
    const root = this.host.canvas.getRootNode() as Document | ShadowRoot;
    const el = root.elementFromPoint(e.clientX, e.clientY);
    return el === this.host.canvas || Boolean(el?.closest('.overlay-layer'));
  }

  private readonly onCancel = (): void => this.cancel();

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.cancel();
  };

  /** The gesture given up: everything back where it was. */
  cancel(): void {
    const g = this.gesture;
    if (!g) return;
    if (this.moved && 'carried' in g) for (const c of g.carried) this.host.moveTo(c.id, c.rect);
    this.end();
    this.host.redraw(true);
  }

  private end(): void {
    this.gesture = null;
    this.moved = false;
    this.held = null;
    this.draft = null;
    this.refused = false;
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('keydown', this.onKey, { capture: true });
  }
}
