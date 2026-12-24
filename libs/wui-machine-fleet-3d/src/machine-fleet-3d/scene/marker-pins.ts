// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The placement markers of an atelier laid out before the zones, drawn as location pins: HTML overlay elements
 * projected from their floor point, the same size on screen whatever the zoom. They are only looked at, with the
 * zones tool, until each one is made a zone or removed in the panel (mf-zones-panel.ts).
 */
import { Vector3, type Camera } from 'three';
import type { PlacementMarker } from '../types.js';

interface PinEntry {
  marker: PlacementMarker;
  el: HTMLElement;
}

export class MarkerPins {
  private entries: PinEntry[] = [];
  private visible = false;
  private readonly world = new Vector3();

  constructor(private readonly overlay: HTMLElement) {}

  setMarkers(markers: readonly PlacementMarker[]): void {
    this.dispose();
    this.entries = markers.map((marker) => {
      const el = pinElement(marker.label);
      el.style.display = 'none';
      this.overlay.appendChild(el);
      return { marker, el };
    });
  }

  setVisible(on: boolean): void {
    this.visible = on;
    if (!on) for (const e of this.entries) e.el.style.display = 'none';
  }

  /** Project every pin onto the screen. */
  update(camera: Camera, width: number, height: number): void {
    if (!this.visible) return;
    for (const e of this.entries) {
      this.world.set(e.marker.x, 0, e.marker.z).project(camera);
      const behind = this.world.z > 1 || this.world.z < -1;
      const x = ((this.world.x + 1) / 2) * width;
      const y = ((1 - this.world.y) / 2) * height;
      const out = behind || x < -40 || x > width + 40 || y < -40 || y > height + 40;
      e.el.style.display = out ? 'none' : '';
      if (!out) e.el.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  dispose(): void {
    for (const e of this.entries) e.el.remove();
    this.entries = [];
  }
}

/** A pin: the location icon, its tip on the anchor, and the marker's name beside it. */
function pinElement(label: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'mf-pin';
  const icon = document.createElement('ix-icon');
  icon.setAttribute('name', 'location');
  icon.setAttribute('size', '32');
  icon.className = 'mf-pin__icon';
  const name = document.createElement('span');
  name.className = 'mf-pin__name';
  name.textContent = label;
  el.append(icon, name);
  return el;
}
