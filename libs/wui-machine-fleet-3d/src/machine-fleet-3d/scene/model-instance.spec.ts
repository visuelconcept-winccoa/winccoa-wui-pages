// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** A GLB machine plays the animation of its state. */
import { AnimationClip, Group, NumberKeyframeTrack } from 'three';
import { describe, expect, it } from 'vitest';
import { ModelInstance } from './model-instance.js';
import type { LoadedModel } from './model-cache.js';

/** `mf-run` slides the table to x = 8 in 8 s; `hood` lifts the hood to y = 2 in 1 s. */
function model(): LoadedModel {
  const scene = new Group();
  for (const name of ['table', 'hood']) {
    const node = new Group();
    node.name = name;
    scene.add(node);
  }
  return {
    scene,
    animations: [
      new AnimationClip('hood', 1, [new NumberKeyframeTrack('hood.position[y]', [0, 1], [0, 2])]),
      new AnimationClip('mf-run', 8, [new NumberKeyframeTrack('table.position[x]', [0, 8], [0, 8])])
    ]
  };
}

const run = (m: ModelInstance, seconds: number): void => {
  for (let t = 0; t < seconds; t += 0.05) m.advance(0.05);
};
const pose = (m: ModelInstance): { table: number; hood: number } => ({
  table: m.root.getObjectByName('table')?.position.x ?? 0,
  hood: m.root.getObjectByName('hood')?.position.y ?? 0
});

describe('ModelInstance', () => {
  it('without a choice, runs while producing and keeps its pose otherwise', () => {
    const m = new ModelInstance(model());
    m.setState('#fff', false);
    expect(m.animating).toBe(false);
    m.setState('#fff', true);
    run(m, 0.5);
    const { table } = pose(m);
    m.setState('#fff', false);
    expect(m.animating).toBe(false);
    run(m, 1);
    expect(pose(m).table).toBe(table);
  });

  it('plays once the animation of a state, holds it, and gives the pose back to the next one', () => {
    const m = new ModelInstance(model());
    m.setState('#fff', true);
    run(m, 0.5);
    m.setState('#fff', false, { clip: 'hood', once: true });
    run(m, 2);
    expect(m.animating).toBe(false);
    expect(pose(m).hood).toBeCloseTo(2);
    expect(pose(m).table).toBe(0);
    // The live values tell the same state again: not played again.
    m.setState('#fff', false, { clip: 'hood', once: true });
    expect(m.animating).toBe(false);
    m.setState('#fff', true);
    run(m, 1);
    expect(pose(m).hood).toBeCloseTo(0);
    expect(m.root.getObjectByName('hood')?.matrix.elements[13]).toBeCloseTo(0);
    expect(m.animating).toBe(true);
  });

  it('a machine that appears in the state of a once-played animation shows its end', () => {
    const m = new ModelInstance(model());
    m.setState('#fff', false, { clip: 'hood', once: true });
    expect(m.animating).toBe(false);
    expect(pose(m).hood).toBeCloseTo(2);
  });

  it('held still, or with an animation the model no longer has', () => {
    const m = new ModelInstance(model());
    m.setState('#fff', true, { clip: '' });
    expect(m.animating).toBe(false);
    m.setState('#fff', true, { clip: 'gone' });
    run(m, 0.5);
    expect(m.animating).toBe(true);
    m.setState('#fff', true, { clip: '' });
    expect(m.animating).toBe(false);
  });

  it('tries an animation out whatever the state, then comes back to it', () => {
    const m = new ModelInstance(model());
    m.setState('#fff', false);
    m.tryOut({ clip: 'hood' });
    run(m, 0.6);
    m.setState('#fff', false);
    expect(m.animating).toBe(true);
    m.tryOut(null);
    run(m, 1);
    expect(m.animating).toBe(false);
    expect(pose(m).hood).toBeCloseTo(0);
  });
});
