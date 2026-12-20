// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_BUILDING, type BuildingConfig } from '../types.js';
import { SHED_RISE, framePlacements } from './building-frame.js';
import { partName } from './building-kit.js';

const cfg: BuildingConfig = { ...DEFAULT_BUILDING, length: 40, width: 20, height: 8, bays: 2, colStep: 10, roofType: 'shed' };

describe('framePlacements', () => {
  it('puts a post and its plate at every column, the post as high as the eaves', () => {
    const at = framePlacements(cfg);
    // 5 columns along the length × 3 lines across (2 bays).
    expect(at['mf-post']).toHaveLength(15);
    expect(at['mf-plate']).toHaveLength(15);
    const scale = new Vector3();
    at['mf-post'][0].decompose(new Vector3(), new Quaternion(), scale);
    expect(scale.y).toBeCloseTo(cfg.height);
  });

  it('leaves out the outline posts when the perimeter columns are hidden', () => {
    const at = framePlacements({ ...cfg, showPerimeterColumns: false });
    // Only the inner line (z = 0) between the two end columns: 3 posts.
    expect(at['mf-post']).toHaveLength(3);
  });

  it('runs the trusses and purlins up to the ridge, never above it', () => {
    const at = framePlacements(cfg);
    const top = cfg.height + SHED_RISE;
    for (const part of ['mf-truss', 'mf-purlin'] as const) {
      expect(at[part].length).toBeGreaterThan(0);
      for (const m of at[part]) expect(new Vector3().setFromMatrixPosition(m).y).toBeLessThan(top);
    }
    // One gutter per wall line.
    expect(at['mf-gutter']).toHaveLength(cfg.bays + 1);
  });
});

describe('partName', () => {
  it("drops Blender's numbered suffix, with or without its dot", () => {
    expect(partName('mf-post')).toBe('mf-post');
    expect(partName('mf-post.001')).toBe('mf-post');
    expect(partName('mf-post001')).toBe('mf-post');
  });
});
