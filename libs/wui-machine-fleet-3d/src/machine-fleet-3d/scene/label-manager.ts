// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * HTML overlay labels projected from 3D anchors.
 *
 * A machine whose symbol asks for it (`MachineDef.showName`, none by default) has a compact **tag** over it — its name,
 * edged in the colour of its state — and a thin **leader line** from the top of the machine to the tag when the tag had
 * to move away.
 *
 * The tags replaced the bubbles of KPIs and their status dots (0.12.0): the detail panel says the rest, and a tag is
 * only read and tapped — never dragged nor resized — so it works with a finger as with a mouse. Each tag sits right
 * above its machine (#55); the tags are decluttered every frame (a greedy search of the nearest free spot, upward first,
 * then sideways) so they never overlap, and a leader is drawn only for a tag moved away from its machine, to the edge
 * of the tag that faces it (leader-end.ts). Far machines show no tag.
 */
import { Vector3, type Camera } from 'three';
import { DEFAULT_STATE_MAPPINGS, machineStateLook, type Machine, type MachineStateLook } from '../types.js';
import { MSG, localize } from '../i18n.js';
import { leaderEnd } from './leader-end.js';

/** Beyond this distance no tag is shown, or beyond TAG_DIST_PER_SPAN times the
 * building's longest side for a larger building, so that its whole view still shows the tags. */
const TAG_MAX_DIST = 280;
const TAG_DIST_PER_SPAN = 2;
/** Gap (px) between the top of the machine and the tag's bottom edge, and between tags. */
const LEADER_LEN = 10;
const DECLUTTER_GAP = 4;
/** Size (px) of a tag not measured yet. */
const DEFAULT_TAG_W = 120;
const DEFAULT_TAG_H = 26;
const EDGE_PAD = 2;
/** Candidate spots of a tag around its own (half-width column steps, row steps up; a negative row is below the
 * machine), cheapest first: up costs less than sideways, below the machine the most — so tags stay above their
 * machine whenever there is room. */
const SPOTS: [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let i = -4; i <= 4; i++) for (let j = -3; j <= 5; j++) out.push([i, j]);
  const cost = ([i, j]: [number, number]): number => Math.abs(i) * 1.6 + (j >= 0 ? j : 4 - j * 2);
  return out.sort((a, b) => cost(a) - cost(b));
})();
const HIDDEN = 'none';
const STATE_VAR = '--mf-state';
/** Modifier of the tag of a machine "à placer". */
const TAG_TO_PLACE_CLS = 'mf-label--to-place';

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
  leaderEl: HTMLElement;
  /** Tooltip last set, so that it is written only when it changes. */
  title: string;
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
  private editMode = false;
  /** Machines left out by the filter bar: no tag. */
  private filteredOut: ReadonlySet<string> = new Set();
  private readonly anchor = new Vector3();
  private buildingBounds: BuildingBounds | null = null;
  /** A machine's state as its own mapping shows it (colour, label); the built-in mapping until told otherwise. */
  private look: (m: Machine) => MachineStateLook = (m) => machineStateLook(DEFAULT_STATE_MAPPINGS, m);

  /** Fired when the pointer enters a machine's tag (its id), and leaves it (null). */
  onHover: ((id: string | null) => void) | null = null;
  /** Fired on a double click on a machine's tag, outside edit mode. */
  onDoubleClick: ((id: string) => void) | null = null;

  constructor(
    private readonly overlay: HTMLElement,
    private readonly onSelect: (id: string) => void
  ) {}

  /** How a machine's state shows (the tag's edge and leader, the state in its tooltip): by its own mapping. */
  setLook(look: (m: Machine) => MachineStateLook): void {
    this.look = look;
  }

  setMachines(machines: Machine[]): void {
    this.clearEntries();
    for (const machine of machines) {
      if (machine.suppressLabel) continue;
      // Hidden until a frame places it: a rebuilt tag (an atelier saved, a symbol added) would otherwise stay in
      // the top-left corner (winccoa-fra-msp-stma#379).
      const entry = this.createEntry(machine);
      this.hideEntry(entry);
      this.entries.push(entry);
    }
  }

  /** One machine rebuilt (its settings changed): its tag anew, the others untouched. */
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

  /** Off while the tools of the floor are in use: nothing floats over the plan. */
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.hideAll();
  }

  /** Edit mode: a double click no longer opens a machine's dashboard. */
  setEditMode(on: boolean): void {
    this.editMode = on;
  }

  setFilteredOut(ids: ReadonlySet<string>): void {
    this.filteredOut = ids;
    for (const entry of this.entries) if (ids.has(entry.machine.id)) this.hideEntry(entry);
  }

  /** Building footprint, for the distance beyond which no tag shows. */
  setBuildingBounds(bounds: BuildingBounds): void {
    this.buildingBounds = bounds;
  }

  update(camera: Camera, width: number, height: number): void {
    if (!this.enabled) return;
    // Pass 1: project anchors, paint tags.
    const placeable: Placeable[] = [];
    for (const entry of this.entries) {
      const place = this.updateAnchor(entry, camera, width, height);
      if (place) placeable.push(place);
    }
    // Pass 2: each tag above its machine, decluttered, then the leaders.
    this.placeTags(placeable, width, height);
  }

  dispose(): void {
    this.clearEntries();
  }

  private createEntry(machine: Machine): LabelEntry {
    const onPick = (e: PointerEvent): void => {
      e.stopPropagation();
      if (e.button === 0) this.onSelect(machine.id);
    };
    const onDouble = (): void => {
      if (!this.editMode) this.onDoubleClick?.(machine.id);
    };
    const leaderEl = document.createElement('div');
    leaderEl.className = 'mf-leader';
    // The leader stands out while the pointer is over this machine's tag, so the pair reads at a glance.
    const onEnter = (): void => {
      leaderEl.classList.add('mf-leader--hover');
      this.onHover?.(machine.id);
    };
    const onLeave = (): void => {
      leaderEl.classList.remove('mf-leader--hover');
      this.onHover?.(null);
    };
    const el = document.createElement('div');
    el.className = 'mf-label';
    el.setAttribute('role', 'button');
    el.textContent = machine.name;
    el.addEventListener('pointerdown', onPick);
    el.addEventListener('dblclick', onDouble);
    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointerleave', onLeave);
    this.overlay.append(leaderEl, el);
    return { machine, el, leaderEl, title: '' };
  }

  /** Project the anchor and colour the tag. Returns a placeable when the tag should be shown, else null. */
  private updateAnchor(entry: LabelEntry, camera: Camera, width: number, height: number): Placeable | null {
    const { machine, el, leaderEl } = entry;
    if (this.filteredOut.has(machine.id)) {
      this.hideEntry(entry);
      return null;
    }
    this.anchor.set(machine.mesh.position.x, machine.topY, machine.mesh.position.z);
    const dist = camera.position.distanceTo(this.anchor);
    const projected = this.anchor.clone().project(camera);
    // Hide entirely when the anchor is behind the camera or outside the view frustum, rather than clamping the tag
    // into a screen corner.
    if (projected.z > 1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) {
      this.hideEntry(entry);
      return null;
    }
    const ax = (projected.x * 0.5 + 0.5) * width;
    const ay = (-projected.y * 0.5 + 0.5) * height;
    const look = this.look(machine);
    const color = look.color;
    for (const part of [el, leaderEl]) part.style.setProperty(STATE_VAR, color);
    this.describe(entry, look.label);
    if (dist > this.tagMaxDist()) {
      this.hideEntry(entry);
      return null;
    }
    el.style.display = 'block';
    return { entry, ax, ay };
  }

  /** Camera distance beyond which no tag is shown, by the building's size. */
  private tagMaxDist(): number {
    const b = this.buildingBounds;
    if (!b) return TAG_MAX_DIST;
    return Math.max(TAG_MAX_DIST, TAG_DIST_PER_SPAN * Math.max(b.x2 - b.x1, b.z2 - b.z1));
  }

  /** Tooltip and accessible name of the tag (name — state), and the "à placer" mark, as text too. */
  private describe(entry: LabelEntry, state: string): void {
    const { machine, el } = entry;
    const toPlace = machine.toPlace === true;
    const title = toPlace
      ? `${machine.name} — ${localize(MSG.toPlace.label)} : ${localize(MSG.toPlace.hint)}`
      : `${machine.name} — ${state}`;
    if (title === entry.title) return;
    entry.title = title;
    el.classList.toggle(TAG_TO_PLACE_CLS, toPlace);
    el.title = title;
    el.setAttribute('aria-label', title);
  }

  /**
   * Each tag right above its machine (#55): nearest machines first (lowest on screen), each takes the cheapest
   * free spot around its own — straight above, else higher, else sideways (SPOTS). A leader joins the top of the machine to a tag
   * moved away from its machine.
   */
  private placeTags(placeable: Placeable[], width: number, height: number): void {
    const placed: Rect[] = [];
    const sorted = [...placeable].sort((a, b) => b.ay - a.ay);
    for (const item of sorted) {
      const w = item.entry.el.offsetWidth || DEFAULT_TAG_W;
      const h = item.entry.el.offsetHeight || DEFAULT_TAG_H;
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

  // eslint-disable-next-line max-params -- a rect and the viewport it is kept in
  private clampRect(x: number, y: number, w: number, h: number, width: number, height: number): Rect {
    return {
      x: Math.max(EDGE_PAD, Math.min(x, width - w - EDGE_PAD)),
      y: Math.max(EDGE_PAD, Math.min(y, height - h - EDGE_PAD)),
      w,
      h
    };
  }

  /** Put the tag at `r`; when `moved` away, a leader from the top of the machine to the edge of the tag that faces it. */
  private setBox(item: Placeable, r: Rect, moved: boolean): void {
    const { entry, ax, ay } = item;
    entry.el.style.transform = `translate(${r.x}px, ${r.y}px)`;
    const end = moved ? leaderEnd(r, ax, ay) : null;
    if (end) this.drawLeader(entry, ax, ay, end[0], end[1]);
    else entry.leaderEl.style.display = HIDDEN;
  }

  private drawLeader(entry: LabelEntry, sx: number, sy: number, ex: number, ey: number): void {
    const dx = ex - sx;
    const dy = ey - sy;
    entry.leaderEl.style.display = 'block';
    entry.leaderEl.style.width = `${Math.hypot(dx, dy)}px`;
    entry.leaderEl.style.transform = `translate(${sx}px, ${sy}px) rotate(${Math.atan2(dy, dx)}rad)`;
  }

  private hideEntry(entry: LabelEntry): void {
    for (const el of [entry.el, entry.leaderEl]) el.style.display = HIDDEN;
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
    e.leaderEl.remove();
  }
}
