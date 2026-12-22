// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { CloseUp, frontDirection, type CameraPose } from './close-up.js';

const OVERVIEW: CameraPose = { pos: [200, 200, 200], target: [0, 0, 0] };
const NEAR_A: CameraPose = { pos: [10, 10, 10], target: [0, 2, 0] };
const NEAR_B: CameraPose = { pos: [70, 10, 10], target: [60, 2, 0] };

describe('CloseUp', () => {
  it('goes close to the machine, then back', () => {
    const c = new CloseUp();
    expect(c.toggle('a', OVERVIEW, NEAR_A)).toBe(NEAR_A);
    expect(c.toggle('a', NEAR_A, NEAR_A)).toBe(OVERVIEW);
    expect(c.toggle('a', OVERVIEW, NEAR_A)).toBe(NEAR_A);
  });

  it('goes back after the user turned around the machine', () => {
    const c = new CloseUp();
    c.toggle('a', OVERVIEW, NEAR_A);
    expect(c.toggle('a', { pos: [-10, 12, 10], target: [0, 2, 0] }, NEAR_A)).toBe(OVERVIEW);
  });

  it('from a machine to another, keeps the view before the first one', () => {
    const c = new CloseUp();
    c.toggle('a', OVERVIEW, NEAR_A);
    expect(c.toggle('b', NEAR_A, NEAR_B)).toBe(NEAR_B);
    expect(c.toggle('b', NEAR_B, NEAR_B)).toBe(OVERVIEW);
  });

  it('starts again once the camera was taken away', () => {
    const c = new CloseUp();
    c.toggle('a', OVERVIEW, NEAR_A);
    const away: CameraPose = { pos: [90, 90, 90], target: [0, 0, 0] };
    expect(c.toggle('a', away, NEAR_A)).toBe(NEAR_A);
    expect(c.toggle('a', NEAR_A, NEAR_A)).toBe(away);
  });

  it('forgets the way back on reset', () => {
    const c = new CloseUp();
    c.toggle('a', OVERVIEW, NEAR_A);
    c.reset();
    expect(c.toggle('a', NEAR_A, NEAR_A)).toBe(NEAR_A);
  });
});

describe('frontDirection', () => {
  for (const degrees of [0, 45, 90, 135, 180, 225, 270, 315]) {
    it(`faces the front of a machine turned by ${degrees}°`, () => {
      const machine = new Object3D();
      machine.rotation.y = (degrees * Math.PI) / 180;
      const front = new Vector3(0, 0, 1).applyQuaternion(machine.quaternion);
      const dir = new Vector3(...frontDirection(machine.rotation.y));
      expect(dir.length()).toBeCloseTo(1);
      // Within 45° of the front, whatever the rotation.
      expect(dir.dot(front)).toBeGreaterThan(Math.SQRT1_2);
    });
  }
});
