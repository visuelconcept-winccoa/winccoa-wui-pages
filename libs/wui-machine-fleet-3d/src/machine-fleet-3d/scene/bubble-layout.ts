// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Where the bubbles of the atelier view go (winccoa-fra-msp-stma#436), in screen pixels, no DOM: the label layout
 * (label-manager.ts) calls it every frame, the unit tests drive it.
 *
 * - **Automatic bubbles keep their place.** A bubble first takes the cheapest free spot around its machine (#55:
 *   straight above, else higher, else sideways — {@link SPOTS}), and remembers it, as a spot relative to its machine.
 *   On the next frames it stays there as long as it is mostly in the view and the bubbles already placed cover at
 *   most {@link MAX_COVER} of it: a resized window or panel, a moved camera, a bubble grown by its data no longer
 *   make it jump. Only a bubble mostly hidden, or mostly out of the view, looks for a new spot. A bubble moved away
 *   from its preferred spot goes back to a cheaper one only once it has been clearly free for
 *   {@link RETURN_FRAMES} frames in a row (hysteresis: no bubble going back and forth).
 * - **Bubbles placed by hand follow the zoom.** Their offset from the dot is kept with the scale it was set at
 *   (pixels per metre at the machine); shown at another scale, it is scaled with it ({@link offsetFactor}): zooming
 *   out brings the bubble closer to its machine, as the scene shrinks.
 */

/** A screen rectangle (px): top-left corner, width, height. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Gap (px) the dot sits below the bubble's bottom edge. */
export const LEADER_LEN = 16;
/** Gap (px) kept between bubbles. */
export const DECLUTTER_GAP = 6;
/** Margin (px) a bubble keeps from the edges of the view. */
export const EDGE_PAD = 2;
/** Share of a bubble the others may cover before it looks for another spot (#436: a slight overlap is accepted). */
export const MAX_COVER = 0.4;
/** Share of a bubble that must be in the view at its spot (before it is kept in the view) for it to stay there. */
export const MIN_VISIBLE = 0.5;
/** Frames a cheaper spot must stay clearly free before a bubble goes back to it (about half a second). */
export const RETURN_FRAMES = 30;
/** Bounds of the factor applied to the offset of a bubble placed by hand, so that it stays usable at any zoom. */
export const OFFSET_FACTOR_MIN = 0.1;
export const OFFSET_FACTOR_MAX = 4;

/**
 * Candidate spots of a bubble around its own (half-width column steps, row steps up; a negative row is below the
 * machine), cheapest first: up costs less than sideways, below the machine the most — so bubbles stay above their
 * machine whenever there is room.
 */
export const SPOTS: readonly [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let i = -4; i <= 4; i++) for (let j = -3; j <= 5; j++) out.push([i, j]);
  const cost = ([i, j]: [number, number]): number => Math.abs(i) * 1.6 + (j >= 0 ? j : 4 - j * 2);
  return out.sort((a, b) => cost(a) - cost(b));
})();

/** What a bubble remembers of its place: its spot (index in {@link SPOTS}), and for how long a cheaper one is free. */
export interface SpotMemory {
  spot: number;
  freeFrames: number;
}

/** A bubble to place automatically: its machine's dot (ax, ay) and its size. */
export interface AutoBubble {
  id: string;
  ax: number;
  ay: number;
  w: number;
  h: number;
}

/** Where a bubble goes, and whether it is away from its own spot (a leader is then drawn). */
export interface BubblePlace {
  r: Rect;
  moved: boolean;
}

/** Whether two rectangles overlap or come closer than `gap`. */
export function rectsOverlap(a: Rect, b: Rect, gap: number): boolean {
  return !(a.x + a.w + gap < b.x || b.x + b.w + gap < a.x || a.y + a.h + gap < b.y || b.y + b.h + gap < a.y);
}

/** Area (px²) two rectangles share. */
export function intersectionArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Share of `r` the obstacles cover (their areas added: several obstacles may go over 1). */
export function coveredFraction(r: Rect, obstacles: readonly Rect[]): number {
  const area = r.w * r.h;
  if (area <= 0) return 0;
  let covered = 0;
  for (const o of obstacles) covered += intersectionArea(r, o);
  return covered / area;
}

/** Share of `r` inside the view. */
export function visibleFraction(r: Rect, width: number, height: number): number {
  const area = r.w * r.h;
  return area > 0 ? intersectionArea(r, { x: 0, y: 0, w: width, h: height }) / area : 0;
}

/** The rectangle kept inside the view, EDGE_PAD from its edges. */
// eslint-disable-next-line max-params -- a rect and the viewport it is kept in
export function clampRect(x: number, y: number, w: number, h: number, width: number, height: number): Rect {
  return {
    x: Math.max(EDGE_PAD, Math.min(x, width - w - EDGE_PAD)),
    y: Math.max(EDGE_PAD, Math.min(y, height - h - EDGE_PAD)),
    w,
    h
  };
}

/** The bubble's own spot: centred right above its machine's dot. */
function home(b: AutoBubble): { x: number; y: number } {
  return { x: b.ax - b.w / 2, y: b.ay - LEADER_LEN - b.h };
}

/** The bubble at a spot of {@link SPOTS}, before it is kept in the view. */
export function spotRect(b: AutoBubble, spot: number): Rect {
  const [i, j] = SPOTS[spot] ?? [0, 0];
  const o = home(b);
  return { x: o.x + i * (b.w / 2 + DECLUTTER_GAP), y: o.y - j * (b.h + DECLUTTER_GAP), w: b.w, h: b.h };
}

/** The first spot free of every obstacle; none free (a crowded view): the one they cover the least. */
function searchSpot(b: AutoBubble, placed: readonly Rect[], width: number, height: number): number {
  let best = 0;
  let bestCover = Infinity;
  for (let k = 0; k < SPOTS.length; k++) {
    const raw = spotRect(b, k);
    const r = clampRect(raw.x, raw.y, raw.w, raw.h, width, height);
    let cover = 0;
    for (const p of placed) if (rectsOverlap(r, p, DECLUTTER_GAP)) cover += Math.max(1, intersectionArea(r, p));
    if (cover === 0) return k;
    if (cover < bestCover) {
      bestCover = cover;
      best = k;
    }
  }
  return best;
}

/** A spot cheaper than `upTo`, wholly in the view and clearly free (twice the usual gap), or -1. */
function cheaperFreeSpot(b: AutoBubble, upTo: number, placed: readonly Rect[], width: number, height: number): number {
  for (let k = 0; k < upTo; k++) {
    const r = spotRect(b, k);
    if (visibleFraction(r, width, height) < 1) continue;
    if (placed.every((p) => !rectsOverlap(r, p, 2 * DECLUTTER_GAP))) return k;
  }
  return -1;
}

/**
 * Place the automatic bubbles (#436), after the obstacles (the machines' dots, the bubbles placed by hand). First
 * those that keep their remembered spot — lowest machines on screen first, as the first placement — then the new
 * ones and those that must move, on the first free spot. `memory` (by machine id) is updated.
 */
export function placeAutoBubbles(
  bubbles: readonly AutoBubble[],
  obstacles: readonly Rect[],
  memory: Map<string, SpotMemory>,
  width: number,
  height: number
): Map<string, BubblePlace> {
  const out = new Map<string, BubblePlace>();
  const placed: Rect[] = [...obstacles];
  const put = (b: AutoBubble, spot: number): void => {
    const raw = spotRect(b, spot);
    const r = clampRect(raw.x, raw.y, raw.w, raw.h, width, height);
    const o = home(b);
    placed.push(r);
    out.set(b.id, { r, moved: r.x !== o.x || r.y !== o.y });
  };
  const ordered = [...bubbles].sort((a, b) => b.ay - a.ay);
  const pending: AutoBubble[] = [];
  for (const b of ordered) {
    const mem = memory.get(b.id);
    if (!mem) {
      pending.push(b);
      continue;
    }
    const raw = spotRect(b, mem.spot);
    const r = clampRect(raw.x, raw.y, raw.w, raw.h, width, height);
    if (visibleFraction(raw, width, height) < MIN_VISIBLE || coveredFraction(r, placed) > MAX_COVER) {
      pending.push(b);
      continue;
    }
    const cheaper = mem.spot > 0 ? cheaperFreeSpot(b, mem.spot, placed, width, height) : -1;
    mem.freeFrames = cheaper < 0 ? 0 : mem.freeFrames + 1;
    if (cheaper >= 0 && mem.freeFrames >= RETURN_FRAMES) {
      mem.spot = cheaper;
      mem.freeFrames = 0;
    }
    put(b, mem.spot);
  }
  for (const b of pending) {
    const spot = searchSpot(b, placed, width, height);
    memory.set(b.id, { spot, freeFrames: 0 });
    put(b, spot);
  }
  return out;
}

/**
 * Factor applied to the offset of a bubble placed by hand: the scale it is shown at over the scale it was set at
 * (pixels per metre at its machine), within {@link OFFSET_FACTOR_MIN}…{@link OFFSET_FACTOR_MAX}; 1 without a usable
 * scale.
 */
export function offsetFactor(scaleNow: number, scaleSet: number): number {
  if (!(scaleNow > 0) || !(scaleSet > 0) || !Number.isFinite(scaleNow) || !Number.isFinite(scaleSet)) return 1;
  return Math.min(OFFSET_FACTOR_MAX, Math.max(OFFSET_FACTOR_MIN, scaleNow / scaleSet));
}

/** A usable offset scale (pixels per metre), rounded to the hundredth for the saved atelier, or undefined. */
export function offsetScale(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : undefined;
}
