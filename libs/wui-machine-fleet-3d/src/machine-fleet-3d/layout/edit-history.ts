// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Undo and redo of an edit session: every change is saved as it is made, so there must be a way back. Each step is the
 * atelier's configuration as a text, compared as a whole: a step is what one save changes, whatever made it, and the
 * values received live are no change.
 */
import { MACHINE_LIVE_FIELDS, persistedAtelier } from '@visuelconcept-winccoa/wui-fleet-core/persisted.js';
import { NO_DATA_STATE, type Atelier, type MachineDef } from '../types.js';

/** Steps kept. */
export const HISTORY_MAX = 50;

/** What of the atelier an undo does not bring back: who it is, who saved it, the welcome page (not set in edit mode). */
const KEPT = ['id', 'dp', 'landing', 'revision', 'updatedBy', 'updatedAt', 'updatedClient'] as const;

/** An atelier as a step of the history. */
export function historyStep(atelier: Atelier): string {
  const doc = persistedAtelier(atelier) as unknown as Record<string, unknown>;
  for (const key of KEPT) delete doc[key];
  doc['machines'] = (doc['machines'] as MachineDef[]).map((m) => ({ ...m, state: undefined }));
  // The same atelier gives the same text, whatever the order its fields were set in.
  return JSON.stringify(doc, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value
  );
}

/** The atelier of a step; its machines take the live values of those shown now (`current`). */
export function fromHistoryStep(step: string, current: readonly MachineDef[]): Partial<Atelier> {
  const doc = JSON.parse(step) as Partial<Atelier>;
  const live = new Map(current.map((m) => [m.id, m as unknown as Record<string, unknown>]));
  doc.machines = (doc.machines ?? []).map((m) => {
    const now = live.get(m.id);
    const out = { ...m, state: NO_DATA_STATE } as unknown as Record<string, unknown>;
    if (now) for (const field of MACHINE_LIVE_FIELDS) if (now[field] !== undefined) out[field] = now[field];
    return out as unknown as MachineDef;
  });
  return doc;
}

export class EditHistory {
  private now: string | null = null;
  private past: string[] = [];
  private future: string[] = [];

  /** The session starts: nothing to undo. */
  start(step: string): void {
    this.now = step;
    this.past = [];
    this.future = [];
  }

  /** The session ends. */
  clear(): void {
    this.now = null;
    this.past = [];
    this.future = [];
  }

  /** The atelier as it is now: a step when it changed since the last one. */
  commit(step: string): void {
    if (this.now === null || step === this.now) return;
    this.past = [...this.past, this.now].slice(-HISTORY_MAX);
    this.future = [];
    this.now = step;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** The step before, now the current one; null when there is none. */
  undo(): string | null {
    const step = this.past.pop();
    if (step === undefined || this.now === null) return null;
    this.future.push(this.now);
    this.now = step;
    return step;
  }

  redo(): string | null {
    const step = this.future.pop();
    if (step === undefined || this.now === null) return null;
    this.past.push(this.now);
    this.now = step;
    return step;
  }
}
