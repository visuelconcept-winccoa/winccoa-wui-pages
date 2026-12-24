// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * What the layout draws on the floor: the zones, and in edit mode the grid, the rectangle each symbol takes (in the
 * alarm colour when it overlaps another one), the zone or the selection being drawn. A few draw calls whatever the
 * number of symbols: everything of a kind is one mesh, coloured per vertex, built again when something moves.
 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial
} from 'three';
import type { BuildingConfig, Zone } from '../types.js';
import { rectCorners, type FloorRect, type LayoutGrid } from '../layout/geometry.js';
import type { ZoneBox } from '../layout/zone-edit.js';

/** The iX theme's colours the layout uses, as the browser resolves them. */
export interface LayoutTokens {
  primary: string;
  alarm: string;
  text: string;
}

export interface LayoutDrawing {
  building: Pick<BuildingConfig, 'length' | 'width'>;
  /** Null: no grid shown. */
  grid: LayoutGrid | null;
  zones: readonly Zone[];
  /** The zone whose handles are shown, and whether it (or what is drawn) stands over another one. */
  zoneId: string | null;
  refused: boolean;
  symbols: readonly { id: string; rect: FloorRect }[];
  selected: ReadonlySet<string>;
  overlaps: ReadonlySet<string>;
  /** The zone or the selection rectangle being drawn. */
  draft: ZoneBox | null;
  /** The outlines are seen through the symbols (edit tools seen from above). */
  through: boolean;
  /** Metres a pixel of the screen shows: the outlines keep their width at any zoom. */
  pixel: number;
}

/** Heights (m) over the floor's own marks, in the order they lie. */
const FILL_Y = 0.05;
const GRID_Y = 0.06;
const EDGE_Y = 0.07;
/** Every so many lines, a stronger one. */
const MAJOR = 5;
/** Lines closer than this on screen (px) are left out: only the stronger ones stay. */
const GRID_MIN_PX = 5;
const HANDLE_PX = 9;

/** Triangles of one colour each, with its opacity. */
class Shapes {
  readonly positions: number[] = [];
  readonly colors: number[] = [];

  quad(corners: readonly (readonly [number, number])[], y: number, color: Color, opacity: number): void {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.positions.push(corners[i][0], y, corners[i][1]);
      this.colors.push(color.r, color.g, color.b, opacity);
    }
  }

  /** The inside edge of a rectangle, `width` metres wide. */
  outline(rect: FloorRect, y: number, width: number, color: Color, opacity: number): void {
    const w = Math.min(width, rect.w / 2, rect.d / 2);
    const outer = rectCorners(rect);
    const inner = rectCorners({ ...rect, w: rect.w - 2 * w, d: rect.d - 2 * w });
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad([outer[i], outer[j], inner[j], inner[i]], y, color, opacity);
    }
  }

  fill(geometry: BufferGeometry): void {
    // The buffers of the last shapes are freed, the new ones sent.
    geometry.dispose();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 4));
    geometry.boundingSphere = null;
  }
}

const boxRect = (b: ZoneBox): FloorRect => ({ x: b.x + b.w / 2, z: b.z + b.d / 2, w: b.w, d: b.d, angle: 0 });

/** The grid lines as segments: `major` ones, or the others. */
function gridLines(grid: LayoutGrid, building: LayoutDrawing['building'], major: boolean): number[] {
  const out: number[] = [];
  const x2 = grid.originX + building.length;
  const z2 = grid.originZ + building.width;
  const lines = (origin: number, length: number, push: (at: number) => void): void => {
    for (let i = 0; i * grid.step <= length + 1e-6; i++) if ((i % MAJOR === 0) === major) push(origin + i * grid.step);
  };
  lines(grid.originX, building.length, (x) => out.push(x, GRID_Y, grid.originZ, x, GRID_Y, z2));
  lines(grid.originZ, building.width, (z) => out.push(grid.originX, GRID_Y, z, x2, GRID_Y, z));
  return out;
}

export class LayoutOverlay {
  readonly group = new Group();
  private readonly fills = new Mesh(new BufferGeometry(), shapeMaterial());
  private readonly edges = new Mesh(new BufferGeometry(), shapeMaterial());
  private readonly minor = new LineSegments(new BufferGeometry(), lineMaterial(0.22));
  private readonly major = new LineSegments(new BufferGeometry(), lineMaterial(0.5));
  private readonly handles = new Points(
    new BufferGeometry(),
    new PointsMaterial({ size: HANDLE_PX, sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false, fog: false })
  );
  private readonly primary = new Color('#3b82f6');
  private readonly alarm = new Color('#ef4444');
  private gridKey = '';

  constructor() {
    for (const [i, part] of [this.fills, this.minor, this.major, this.edges, this.handles].entries()) {
      part.renderOrder = i + 1;
      part.frustumCulled = false;
      this.group.add(part);
    }
    this.group.name = 'layout';
    this.group.matrixAutoUpdate = false;
  }

  setTokens(tokens: LayoutTokens): void {
    this.primary.setStyle(tokens.primary);
    this.alarm.setStyle(tokens.alarm);
    for (const lines of [this.minor, this.major]) lines.material.color.setStyle(tokens.text);
    this.handles.material.color.setStyle(tokens.primary);
  }

  draw(d: LayoutDrawing): void {
    this.drawGrid(d);
    const fills = new Shapes();
    const edges = new Shapes();
    const px = d.pixel;
    const color = new Color();
    const corners: number[] = [];
    for (const zone of d.zones) {
      const rect = boxRect(zone);
      const held = zone.id === d.zoneId;
      color.setStyle(zone.color);
      const shown = held && d.refused ? this.alarm : color;
      fills.quad(rectCorners(rect), FILL_Y, shown, held ? 0.3 : 0.18);
      edges.outline(rect, EDGE_Y, Math.max(0.15, (held ? 3 : 2) * px), shown, 0.95);
      if (held) {
        const [mx, mz] = [rect.x, rect.z];
        for (const [x, z] of rectCorners(rect)) corners.push(x, EDGE_Y, z);
        corners.push(mx, EDGE_Y, zone.z, mx, EDGE_Y, zone.z + zone.d, zone.x, EDGE_Y, mz, zone.x + zone.w, EDGE_Y, mz);
      }
    }
    for (const { id, rect } of d.symbols) {
      const selected = d.selected.has(id);
      const over = d.overlaps.has(id);
      if (over || selected) fills.quad(rectCorners(rect), FILL_Y, over ? this.alarm : this.primary, 0.3);
      edges.outline(rect, EDGE_Y, Math.max(0.08, (selected || over ? 2.5 : 1.5) * px), over ? this.alarm : this.primary, selected || over ? 1 : 0.6);
    }
    if (d.draft) {
      const rect = boxRect(d.draft);
      const shown = d.refused ? this.alarm : this.primary;
      fills.quad(rectCorners(rect), FILL_Y, shown, 0.2);
      edges.outline(rect, EDGE_Y, Math.max(0.08, 2 * px), shown, 1);
    }
    fills.fill(this.fills.geometry);
    edges.fill(this.edges.geometry);
    this.edges.material.depthTest = !d.through;
    this.handles.geometry.dispose();
    this.handles.geometry.setAttribute('position', new Float32BufferAttribute(corners, 3));
    this.handles.visible = corners.length > 0;
  }

  private drawGrid({ grid, building, pixel }: LayoutDrawing): void {
    this.major.visible = grid !== null;
    this.minor.visible = grid !== null && grid.step / pixel >= GRID_MIN_PX;
    if (!grid) return;
    const key = [grid.step, building.length, building.width].join();
    if (key === this.gridKey) return;
    this.gridKey = key;
    for (const [lines, major] of [[this.minor, false], [this.major, true]] as const) {
      lines.geometry.dispose();
      lines.geometry.setAttribute('position', new Float32BufferAttribute(gridLines(grid, building, major), 3));
    }
  }

  dispose(): void {
    for (const part of [this.fills, this.edges, this.minor, this.major, this.handles]) {
      part.geometry.dispose();
      part.material.dispose();
    }
  }
}

function shapeMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, fog: false });
}

function lineMaterial(opacity: number): LineBasicMaterial {
  return new LineBasicMaterial({ transparent: true, opacity, depthWrite: false, toneMapped: false, fog: false });
}
