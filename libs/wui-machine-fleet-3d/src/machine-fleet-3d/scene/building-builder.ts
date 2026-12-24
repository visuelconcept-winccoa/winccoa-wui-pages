// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Procedural building generator: floor + outdoor terrain + central walkway +
 * bay separators + steel columns + roof (shed / flat / monoslope) + walls.
 * Ported from the prototype's building section.
 *
 * Walls, gables and roof are opaque ribbed cladding; what stands between the camera and the
 * point looked at fades out in a gradient (columns and trusses too) — see `building-fade.ts`.
 * The whole building is then merged into one mesh per material (`merge-by-material.ts`): a few
 * draw calls whatever the number of columns and trusses.
 *
 * Roof slopes: a pitched panel is a plane turned about X only (−π/2 ± the pitch). The former
 * `YXZ` order with a Z rotation spun the panel in its own plane instead of tilting it, and the
 * rafters were turned the other way (inverted V).
 *
 * Sub-floor pits (machines plunging below Y=0) are intentionally omitted from
 * this first pass — the demo layout keeps every machine on the slab.
 */
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  ShadowMaterial
} from 'three';
import { DEFAULT_COLUMN_COLOR, type BuildingConfig } from '../types.js';
import type { BuildingFade } from './building-fade.js';
import { SHED_RISE, buildFrame } from './building-frame.js';
import type { BuildingKit } from './building-kit.js';
import { FLOOR_PATTERNS } from './floor-patterns.js';
import { mergeByMaterial } from './merge-by-material.js';

export interface BuildingResult {
  group: Group;
  /** Roof sub-group, toggled by the "show roof" control. */
  roofGroup: Group;
}

/** Size (m) of one tile of the cladding texture: one rib every 0.75 m. */
/** The terrain around the building (m): at least this square, else three times the building's longest side. */
const TERRAIN_MIN = 600;
/** How dark the shadows on the terrain are (ShadowMaterial). */
const TERRAIN_SHADOW = 0.22;
const CLAD_TILE = 6;
/** Size (m) of one tile of the Blender kit's baked cladding: 4 ribs. */
const KIT_CLAD_TILE = 1;
const CLAD_TEX_SIZE = 256;
const CLAD_RIB_PX = 32;

/** Ribbed steel cladding, drawn once per building (disposed with it). */
function claddingTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CLAD_TEX_SIZE;
  canvas.height = CLAD_TEX_SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c9ced6';
    ctx.fillRect(0, 0, CLAD_TEX_SIZE, CLAD_TEX_SIZE);
    for (let x = 0; x < CLAD_TEX_SIZE; x += CLAD_RIB_PX) {
      const g = ctx.createLinearGradient(x, 0, x + CLAD_RIB_PX, 0);
      g.addColorStop(0, '#aeb4be');
      g.addColorStop(0.18, '#e4e8ee');
      g.addColorStop(0.34, '#c9ced6');
      g.addColorStop(0.9, '#c3c8d0');
      g.addColorStop(1, '#9fa6b1');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, CLAD_RIB_PX, CLAD_TEX_SIZE);
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Scale a geometry's UVs so its texture repeats every `tile` metres. */
function tiled<T extends BufferGeometry>(geo: T, width: number, height: number, tile = CLAD_TILE): T {
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * width) / tile, (uv.getY(i) * height) / tile);
  return geo;
}

/** Triangles (x, y, z per corner, three corners each) as an indexed geometry with normals and tiled UVs (gables). */
function triangles(corners: number[], uvs: number[]): BufferGeometry {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(corners, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geo.setIndex([...Array.from({ length: corners.length / 3 }).keys()]);
  geo.computeVertexNormals();
  return geo;
}

interface BuildingMaterials {
  steel: MeshStandardMaterial;
  frame: MeshStandardMaterial;
  wall: MeshStandardMaterial;
  roof: MeshStandardMaterial;
  /** Size (m) of one tile of the cladding's texture. */
  tile: number;
}

export class BuildingBuilder {
  /**
   * The Blender building kit (`building-kit.ts`), when the web server serves it: a shed-roof
   * building then takes its instanced steel frame and its baked cladding; otherwise, and for the
   * other roofs, the procedural ones.
   */
  kit: BuildingKit | null = null;

  constructor(private readonly fade: BuildingFade) {}

  build(cfg: BuildingConfig): BuildingResult {
    const root = new Group();
    root.name = 'building';
    const bayW = cfg.width / cfg.bays;
    const roofPeak = cfg.height + SHED_RISE;
    const kit = cfg.roofType === 'shed' ? this.kit : null;
    const mats = this.materials(cfg, kit);

    this.addFloor(root, cfg);
    this.addWalkway(root, cfg);
    this.addSeparators(root, cfg, bayW);
    if (!kit) this.addColumns(root, cfg, bayW, mats.steel);
    if (cfg.showWalls !== false) this.addWalls(root, cfg, bayW, roofPeak, mats);
    const roof = this.addRoof(cfg, bayW, roofPeak, mats, !kit);

    const group = mergeByMaterial(root, 'building');
    const roofGroup = mergeByMaterial(roof, 'roof');
    group.add(roofGroup);
    // The kit's frame is instanced, not merged: added after the merge, its lower part with the
    // building, its trusses with the roof (hidden and faded with it).
    if (kit) {
      const frame = buildFrame(kit, cfg, mats);
      group.add(frame.base);
      roofGroup.add(frame.roof);
    }
    return { group, roofGroup };
  }

  private materials(cfg: BuildingConfig, kit: BuildingKit | null): BuildingMaterials {
    const steelColor = new Color(cfg.columnColor || DEFAULT_COLUMN_COLOR);
    if (kit) {
      const baked = { normalMap: kit.cladNormal, aoMap: kit.cladAo, side: DoubleSide };
      return {
        steel: this.fade.apply(new MeshStandardMaterial({ color: steelColor, metalness: 0.6, roughness: 0.5 })),
        frame: this.fade.apply(new MeshStandardMaterial({ color: 0x5B_65_78, metalness: 0.55, roughness: 0.55 })),
        wall: this.fade.apply(new MeshStandardMaterial({ ...baked, color: 0xC9_D0_D9, roughness: 0.6, metalness: 0.3 }), {
          blend: true
        }),
        roof: this.fade.apply(new MeshStandardMaterial({ ...baked, color: 0x8E_98_A6, roughness: 0.55, metalness: 0.4 }), {
          roof: true,
          blend: true
        }),
        tile: KIT_CLAD_TILE
      };
    }
    const clad = claddingTexture();
    return {
      steel: this.fade.apply(new MeshStandardMaterial({ color: steelColor, metalness: 0.6, roughness: 0.6 })),
      frame: this.fade.apply(new MeshStandardMaterial({ color: 0x5B_65_78, metalness: 0.5 })),
      wall: this.fade.apply(
        new MeshStandardMaterial({ map: clad, color: 0xD3_D9_E1, roughness: 0.7, metalness: 0.2, side: DoubleSide }),
        { blend: true }
      ),
      roof: this.fade.apply(
        new MeshStandardMaterial({ map: clad, color: 0x9A_A4_B2, roughness: 0.6, metalness: 0.35, side: DoubleSide }),
        { roof: true, blend: true }
      ),
      tile: CLAD_TILE
    };
  }

  private addFloor(root: Group, cfg: BuildingConfig): void {
    // Only the shadows of the building and the machines: the sky (sky.ts) shows all around, in the
    // theme's colours (a lit grey ground never matched them, a halo around the building).
    const terrainMat = new ShadowMaterial({ opacity: TERRAIN_SHADOW, depthWrite: false });
    const size = Math.max(TERRAIN_MIN, 3 * Math.max(cfg.length, cfg.width));
    const terrain = new Mesh(new PlaneGeometry(size, size), terrainMat);
    terrain.renderOrder = -1; // first of the transparent objects (the fading building in front of it)
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.y = -0.02;
    terrain.receiveShadow = true;
    root.add(terrain);

    const def = FLOOR_PATTERNS[cfg.floorType] ?? FLOOR_PATTERNS.concrete;
    const tex = def.generate();
    tex.repeat.set(cfg.length / def.tileSize, cfg.width / def.tileSize);
    const floorMat = new MeshStandardMaterial({ map: tex, ...def.matParams });
    const floor = new Mesh(new PlaneGeometry(cfg.length, cfg.width), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    root.add(floor);
  }

  private addWalkway(root: Group, cfg: BuildingConfig): void {
    const len = cfg.length - 16;
    const walkwayMat = new MeshStandardMaterial({
      color: 0x1A_51_40,
      roughness: 0.88,
      emissive: 0x0A_2A_1E,
      emissiveIntensity: 0.4
    });
    const walkway = new Mesh(new PlaneGeometry(len, 3.2), walkwayMat);
    walkway.rotation.x = -Math.PI / 2;
    walkway.position.set(0, 0.015, 0);
    walkway.receiveShadow = true;
    root.add(walkway);

    const whiteLineMat = new MeshBasicMaterial({ color: 0xE5_E7_EB });
    for (const s of [-1, 1]) {
      const line = new Mesh(new PlaneGeometry(len, 0.12), whiteLineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(0, 0.018, s * 1.6);
      root.add(line);
    }
  }

  private addSeparators(root: Group, cfg: BuildingConfig, bayW: number): void {
    const yellowMat = new MeshBasicMaterial({ color: 0xFB_BF_24 });
    const blackMat = new MeshBasicMaterial({ color: 0x11_13_18 });
    for (let i = 1; i < cfg.bays; i++) {
      const z = -cfg.width / 2 + i * bayW;
      if (Math.abs(z) < 2) continue;
      const base = new Mesh(new PlaneGeometry(cfg.length, 0.5), yellowMat);
      base.rotation.x = -Math.PI / 2;
      base.position.set(0, 0.014, z);
      root.add(base);
      const dashCount = Math.floor(cfg.length / 3);
      for (let d = 0; d < dashCount; d += 2) {
        const dash = new Mesh(new PlaneGeometry(1, 0.45), blackMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(-cfg.length / 2 + 1.5 + d * 3, 0.016, z);
        root.add(dash);
      }
    }
    // Yellow edge strips along the long sides.
    const edgeMat = new MeshBasicMaterial({ color: 0xFB_BF_24, transparent: true, opacity: 0.75 });
    for (const z of [-cfg.width / 2, cfg.width / 2]) {
      const edge = new Mesh(new PlaneGeometry(cfg.length, 0.6), edgeMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(0, 0.03, z);
      root.add(edge);
    }
  }

  private addColumns(root: Group, cfg: BuildingConfig, bayW: number, steelMat: MeshStandardMaterial): void {
    const colStep = cfg.colStep || 20;
    const colGeo = new BoxGeometry(0.8, cfg.height, 0.8);
    const perimeter = cfg.showPerimeterColumns !== false;
    const xs: number[] = [];
    for (let x = -cfg.length / 2; x <= cfg.length / 2 + 0.1; x += colStep) xs.push(x);
    for (const [xi, x] of xs.entries()) {
      const xEdge = xi === 0 || xi === xs.length - 1;
      for (let zi = 0; zi <= cfg.bays; zi++) {
        // A column on the building's outline is left out when the perimeter ones are hidden.
        if (!perimeter && (xEdge || zi === 0 || zi === cfg.bays)) continue;
        const z = -cfg.width / 2 + zi * bayW;
        const col = new Mesh(colGeo, steelMat);
        col.position.set(x, cfg.height / 2, z);
        col.castShadow = true;
        root.add(col);
      }
    }
  }

  // eslint-disable-next-line max-lines-per-function -- three roof variants share one builder
  private addRoof(cfg: BuildingConfig, bayW: number, roofPeak: number, mats: BuildingMaterials, trusses: boolean): Group {
    const roofGroup = new Group();
    roofGroup.name = 'roof';
    // "none": building has no roof — return the empty (named) group.
    if (cfg.roofType === 'none') return roofGroup;
    const colStep = cfg.colStep || 20;

    if (cfg.roofType === 'flat') {
      const topH = cfg.height + 1.5;
      const slab = new Mesh(tiled(new BoxGeometry(cfg.length, 0.5, cfg.width), cfg.length, cfg.width), mats.roof);
      slab.position.set(0, topH, 0);
      roofGroup.add(slab);
      for (let i = 0; i <= cfg.bays; i++) {
        const z = -cfg.width / 2 + i * bayW;
        const beam = new Mesh(new BoxGeometry(cfg.length, 0.4, 0.4), mats.frame);
        beam.position.set(0, cfg.height, z);
        roofGroup.add(beam);
      }
      const trussStep = Math.max(colStep * 2, 8);
      for (let x = -cfg.length / 2; x <= cfg.length / 2 + 0.1; x += trussStep) {
        const beam = new Mesh(new BoxGeometry(0.4, 0.4, cfg.width), mats.frame);
        beam.position.set(x, cfg.height, 0);
        roofGroup.add(beam);
      }
    } else if (cfg.roofType === 'monoslope') {
      const lowH = cfg.height;
      const highH = monoslopeHigh(cfg);
      const slopeLen = Math.hypot(cfg.width, highH - lowH);
      const slopeAngle = Math.atan2(highH - lowH, cfg.width);
      // Low at −Z, high at +Z: the plane's +Y (after −π/2) points to −Z, so tilt it by −pitch.
      const slab = new Mesh(tiled(new PlaneGeometry(cfg.length, slopeLen), cfg.length, slopeLen), mats.roof);
      slab.rotation.x = -Math.PI / 2 - slopeAngle;
      slab.position.set(0, (lowH + highH) / 2, 0);
      roofGroup.add(slab);
      const highRidge = new Mesh(new BoxGeometry(cfg.length, 0.5, 0.5), mats.frame);
      highRidge.position.set(0, highH, cfg.width / 2);
      roofGroup.add(highRidge);
      const lowRidge = new Mesh(new BoxGeometry(cfg.length, 0.3, 0.3), mats.frame);
      lowRidge.position.set(0, lowH, -cfg.width / 2);
      roofGroup.add(lowRidge);
      const trussStep = Math.max(colStep * 2, 8);
      for (let x = -cfg.length / 2; x <= cfg.length / 2 + 0.1; x += trussStep) {
        const truss = new Mesh(new BoxGeometry(0.3, 0.3, slopeLen), mats.frame);
        truss.position.set(x, (lowH + highH) / 2, 0);
        truss.rotation.x = -slopeAngle;
        roofGroup.add(truss);
      }
    } else {
      this.addShedRoof(roofGroup, cfg, bayW, roofPeak, mats, trusses ? colStep : 0);
    }
    return roofGroup;
  }

  /** Shed roof panels, and its ridges and trusses unless `colStep` is 0 (the Blender kit's frame stands instead). */
  private addShedRoof(
    roofGroup: Group,
    cfg: BuildingConfig,
    bayW: number,
    roofPeak: number,
    mats: BuildingMaterials,
    colStep: number
  ): void {
    const trussStep = Math.max(colStep * 2, 8);
    const slopeL = Math.hypot(bayW / 2, roofPeak - cfg.height);
    const angle = Math.atan2(roofPeak - cfg.height, bayW / 2);
    const slopeGeo = tiled(new PlaneGeometry(cfg.length, slopeL), cfg.length, slopeL, mats.tile);
    for (let bay = 0; bay < cfg.bays; bay++) {
      const z0 = -cfg.width / 2 + bay * bayW;
      const zC = z0 + bayW / 2;

      // s = −1: the panel rising from z0 to the ridge; s = +1: falling from the ridge to z0 + bayW.
      for (const s of [-1, 1]) {
        const panel = new Mesh(slopeGeo, mats.roof);
        panel.rotation.x = -Math.PI / 2 + s * angle;
        panel.position.set(0, (cfg.height + roofPeak) / 2, zC + (s * bayW) / 4);
        roofGroup.add(panel);
      }
      if (!colStep) continue;

      const ridge = new Mesh(new BoxGeometry(cfg.length, 0.5, 0.5), mats.frame);
      ridge.position.set(0, roofPeak, zC);
      roofGroup.add(ridge);

      for (let x = -cfg.length / 2; x <= cfg.length / 2 + 0.1; x += trussStep) {
        const bot = new Mesh(new BoxGeometry(0.3, 0.3, bayW), mats.frame);
        bot.position.set(x, cfg.height, zC);
        roofGroup.add(bot);
        for (const s of [-1, 1]) {
          const rafter = new Mesh(new BoxGeometry(0.3, 0.3, slopeL), mats.frame);
          rafter.position.set(x, (cfg.height + roofPeak) / 2, zC + (s * bayW) / 4);
          rafter.rotation.x = s * angle;
          roofGroup.add(rafter);
        }
      }
    }
  }

  private addWalls(root: Group, cfg: BuildingConfig, bayW: number, roofPeak: number, mats: BuildingMaterials): void {
    const { wall: wallMat, tile } = mats;
    for (const s of [-1, 1]) {
      const w = new Mesh(tiled(new PlaneGeometry(cfg.length, cfg.height), cfg.length, cfg.height, tile), wallMat);
      w.position.set(0, cfg.height / 2, (s * cfg.width) / 2);
      w.rotation.y = s > 0 ? Math.PI : 0;
      root.add(w);
    }
    for (const s of [-1, 1]) {
      const w = new Mesh(tiled(new PlaneGeometry(cfg.width, cfg.height), cfg.width, cfg.height, tile), wallMat);
      w.position.set((s * cfg.length) / 2, cfg.height / 2, 0);
      w.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      root.add(w);
    }
    const gables = gableTriangles(cfg, bayW, roofPeak, tile);
    if (gables) root.add(new Mesh(gables, wallMat));
  }
}

/** Height of the high side of a monoslope roof. */
function monoslopeHigh(cfg: BuildingConfig): number {
  return cfg.height + Math.max(4, cfg.width * 0.06);
}

/** The gables above the walls, closing the roof at both ends (shed: one per bay; monoslope: one). */
function gableTriangles(cfg: BuildingConfig, bayW: number, roofPeak: number, tile: number): BufferGeometry | null {
  const corners: number[] = [];
  const uvs: number[] = [];
  const h = cfg.height;
  const ends = [-cfg.length / 2, cfg.length / 2];
  if (cfg.roofType === 'shed') {
    for (const x of ends) {
      for (let bay = 0; bay < cfg.bays; bay++) {
        const z0 = -cfg.width / 2 + bay * bayW;
        corners.push(x, h, z0, x, h, z0 + bayW, x, roofPeak, z0 + bayW / 2);
        uvs.push(z0 / tile, 0, (z0 + bayW) / tile, 0, (z0 + bayW / 2) / tile, (roofPeak - h) / tile);
      }
    }
  } else if (cfg.roofType === 'monoslope') {
    const high = monoslopeHigh(cfg);
    const z0 = -cfg.width / 2;
    const z1 = cfg.width / 2;
    for (const x of ends) {
      corners.push(x, h, z0, x, h, z1, x, high, z1);
      uvs.push(z0 / tile, 0, z1 / tile, 0, z1 / tile, (high - h) / tile);
    }
  }
  return corners.length ? triangles(corners, uvs) : null;
}
