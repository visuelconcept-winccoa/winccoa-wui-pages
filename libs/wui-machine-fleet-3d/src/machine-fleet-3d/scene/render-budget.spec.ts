// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** A frame of the 3D view composes no static matrix and animates the nearest machines only. */
import { Group, Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { freezeMatrices, nearestFirst } from './render-budget.js';

describe('freezeMatrices', () => {
  it('composes every matrix once and no longer at each frame', () => {
    const root = new Group();
    const child = new Group();
    root.add(child);
    root.position.set(4, 0, 2);
    child.position.set(0, 1, 0);
    freezeMatrices(root);
    expect(root.matrixAutoUpdate).toBe(false);
    expect(child.matrixAutoUpdate).toBe(false);
    root.updateMatrixWorld();
    expect(child.matrixWorld.equals(new Matrix4().makeTranslation(4, 1, 2))).toBe(true);
    // Moved without updateMatrix: the frame keeps the frozen pose.
    root.position.x = 10;
    root.updateMatrixWorld();
    expect(child.matrixWorld.elements[12]).toBe(4);
    // Moved and told: the node and its descendants follow.
    root.updateMatrix();
    root.updateMatrixWorld();
    expect(child.matrixWorld.elements[12]).toBe(10);
  });
});

describe('nearestFirst', () => {
  const candidates = (): { item: string; distSq: number }[] => [
    { item: 'far', distSq: 900 },
    { item: 'near', distSq: 4 },
    { item: 'mid', distSq: 100 }
  ];

  it('keeps every item when they are within the budget', () => {
    expect(nearestFirst(candidates(), 3)).toEqual(['far', 'near', 'mid']);
  });

  it('keeps the nearest ones beyond the budget', () => {
    expect(nearestFirst(candidates(), 2)).toEqual(['near', 'mid']);
  });
});
