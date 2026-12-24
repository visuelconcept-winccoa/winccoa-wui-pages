// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The name of each zone and the states of its machines, on the front edge of the zone (HTML overlay projected from
 * its floor point, the same size on screen at any zoom). A click tells which one: the page frames it, or selects it.
 */
import { Vector3, type Camera } from 'three';
import type { Zone } from '../types.js';

/** The machines of a zone, counted by what matters: faults, stops, production, not connected. */
export interface ZoneStats {
  fault: number;
  stop: number;
  production: number;
  offline: number;
}

const KINDS = ['fault', 'stop', 'production', 'offline'] as const;

interface ZoneEntry {
  zone: Zone;
  el: HTMLButtonElement;
  nameEl: HTMLElement;
  statsEl: HTMLElement;
  stats: string;
}

export class ZoneLabels {
  onPick: ((id: string) => void) | null = null;
  private entries: ZoneEntry[] = [];
  private visible = true;
  private readonly world = new Vector3();

  constructor(private readonly overlay: HTMLElement) {}

  setZones(zones: readonly Zone[]): void {
    const kept = new Map(this.entries.map((e) => [e.zone.id, e]));
    this.entries = zones.map((zone) => {
      const entry = kept.get(zone.id) ?? this.create(zone);
      kept.delete(zone.id);
      entry.zone = zone;
      entry.nameEl.textContent = zone.name;
      entry.el.style.setProperty('--zone', zone.color);
      return entry;
    });
    for (const gone of kept.values()) gone.el.remove();
  }

  /** The counts of each zone, with the words that say them (tooltip and accessible name). */
  setStats(stats: ReadonlyMap<string, ZoneStats>, words: Record<keyof ZoneStats, string>): void {
    for (const e of this.entries) {
      const counts = stats.get(e.zone.id);
      const shown = counts ? KINDS.filter((k) => counts[k] > 0).map((k) => ({ kind: k, n: counts[k] })) : [];
      const text = [e.zone.name, ...shown.map((s) => `${words[s.kind]} : ${s.n}`)].join(' · ');
      if (text === e.stats) continue;
      e.stats = text;
      e.el.title = text;
      e.el.setAttribute('aria-label', text);
      e.statsEl.replaceChildren(
        ...shown.map(({ kind, n }) => {
          const el = document.createElement('span');
          el.className = `mf-zone__count mf-zone__count--${kind}`;
          el.textContent = String(n);
          return el;
        })
      );
    }
  }

  setVisible(on: boolean): void {
    this.visible = on;
    if (!on) for (const e of this.entries) e.el.style.display = 'none';
  }

  update(camera: Camera, width: number, height: number): void {
    if (!this.visible) return;
    for (const { zone, el } of this.entries) {
      this.world.set(zone.x + zone.w / 2, 0, zone.z + zone.d).project(camera);
      const x = ((this.world.x + 1) / 2) * width;
      const y = ((1 - this.world.y) / 2) * height;
      const out = this.world.z > 1 || this.world.z < -1 || x < 0 || x > width || y < 0 || y > height;
      el.style.display = out ? 'none' : '';
      if (!out) el.style.transform = `translate(-50%, calc(-100% - 4px)) translate(${x}px, ${y}px)`;
    }
  }

  dispose(): void {
    for (const e of this.entries) e.el.remove();
    this.entries = [];
  }

  private create(zone: Zone): ZoneEntry {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'mf-zone';
    el.style.display = 'none';
    const nameEl = document.createElement('span');
    nameEl.className = 'mf-zone__name';
    const statsEl = document.createElement('span');
    statsEl.className = 'mf-zone__stats';
    el.append(nameEl, statsEl);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onPick?.(zone.id);
    });
    this.overlay.appendChild(el);
    return { zone, el, nameEl, statsEl, stats: '' };
  }
}
