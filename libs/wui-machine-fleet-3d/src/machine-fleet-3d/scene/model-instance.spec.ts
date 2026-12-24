// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** A GLB machine plays the animation of its state. */
import { AnimationClip, Group, NumberKeyframeTrack } from 'three';
import { describe, expect, it } from 'vitest';
import { ModelInstance } from './model-instance.js';
import type { LoadedModel } from './model-cache.js';

/** `mf-run` slides the table to x = 8 in 8 s; `hood` lifts the hood to y = 2 in 1 s; `slide` sets the table from 0 to 4. */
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
      new AnimationClip('mf-run', 8, [new NumberKeyframeTrack('table.position[x]', [0, 8], [0, 8])]),
      new AnimationClip('slide', 1, [new NumberKeyframeTrack('table.position[x]', [0, 1], [0, 4])])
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

  it('poses an animation following a value at once, then moves smoothly to the next value', () => {
    const m = new ModelInstance(model());
    m.setState('#fff', false);
    m.setDrives(new Map([['hood', 0.5]]));
    expect(pose(m).hood).toBeCloseTo(1);
    expect(m.root.getObjectByName('hood')?.matrix.elements[13]).toBeCloseTo(1);
    expect(m.animating).toBe(false);
    m.setDrives(new Map([['hood', 1]]));
    expect(m.animating).toBe(true);
    m.advance(0.05);
    expect(pose(m).hood).toBeGreaterThan(1);
    expect(pose(m).hood).toBeLessThan(2);
    run(m, 2);
    expect(pose(m).hood).toBeCloseTo(2);
    expect(m.animating).toBe(false);
  });

  it('a state no longer plays an animation following a value: the run one falls to the next clip', () => {
    const m = new ModelInstance(model());
    m.setDrives(new Map([['mf-run', null]]));
    m.setState('#fff', true, { clip: 'mf-run' });
    // The first clip that follows no value plays instead.
    run(m, 0.5);
    expect(pose(m).hood).toBeGreaterThan(0);
    expect(pose(m).table).toBe(0);
  });

  it('lets an animation go when its value is unknown or it no longer follows one: back to the model as built', () => {
    const m = new ModelInstance(model());
    m.setState('#fff', false, { clip: '' });
    m.setDrives(new Map([['hood', 1]]));
    expect(pose(m).hood).toBeCloseTo(2);
    m.setDrives(new Map([['hood', null]]));
    expect(pose(m).hood).toBeCloseTo(0);
    m.setDrives(new Map([['hood', 1]]));
    m.setDrives(new Map());
    expect(pose(m).hood).toBeCloseTo(0);
  });

  it('is set by hand to be seen, then goes back to its value', () => {
    const m = new ModelInstance(model());
    m.setState('#fff', false, { clip: '' });
    m.setDrives(new Map([['hood', 0]]));
    m.tryDrive('hood', 0.75);
    expect(pose(m).hood).toBeCloseTo(1.5);
    m.tryDrive('hood', null);
    run(m, 2);
    expect(pose(m).hood).toBeCloseTo(0);
  });

  it('while it has a value, an animation following one moves its nodes alone: the state animation leaves them', () => {
    const m = new ModelInstance(model());
    m.setState('#fff', true);
    m.setDrives(new Map([['slide', 0.5]]));
    run(m, 1);
    // mf-run moves the table too, but not while slide has a value.
    expect(pose(m).table).toBeCloseTo(2);
    expect(m.animating).toBe(true);
    m.setDrives(new Map([['slide', null]]));
    const before = pose(m).table;
    run(m, 0.5);
    expect(pose(m).table).not.toBeCloseTo(before);
  });
});
