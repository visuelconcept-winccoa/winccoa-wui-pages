// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Double click on a machine: the camera goes close to it; again on the same machine, back to where it was.
 * From one machine to another, the way back stays the view before the first one. A camera taken away from the
 * machine since (dragged, zoomed out, a viewpoint…) has left the close-up: the next double click starts a new one.
 */

/** A camera pose, as the orbit camera gives and takes it. */
export interface CameraPose {
  pos: [number, number, number];
  target: [number, number, number];
}

/** Still close to the machine: the camera within this many times the close-up's distance from it. */
const NEAR_FACTOR = 2;

/** From the machine to the camera, in the machine's own axes: its front (+Z), a little from the right and above. */
const FRONT_VIEW = { x: 0.5, y: 0.6, z: 1 };

/** Where the camera stands from a machine turned by `rotationY` (radians) to see its front: a unit vector. */
export function frontDirection(rotationY: number): [number, number, number] {
  const { x, y, z } = FRONT_VIEW;
  const length = Math.hypot(x, y, z);
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  return [(x * cos + z * sin) / length, y / length, (z * cos - x * sin) / length];
}

const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class CloseUp {
  private current: { id: string; near: CameraPose; back: CameraPose } | null = null;

  /** Where the camera goes on a double click on machine `id`: from `camera`, `near` being the pose close to it. */
  toggle(id: string, camera: CameraPose, near: CameraPose): CameraPose {
    const was = this.current && isNear(camera, this.current.near) ? this.current : null;
    if (was?.id === id) {
      this.current = null;
      return was.back;
    }
    this.current = { id, near, back: was?.back ?? camera };
    return near;
  }

  /** The way back forgotten (2D / 3D switched: the pose is of the other mode). */
  reset(): void {
    this.current = null;
  }
}

function isNear(camera: CameraPose, near: CameraPose): boolean {
  return distance(camera.pos, near.target) <= NEAR_FACTOR * distance(near.pos, near.target);
}
