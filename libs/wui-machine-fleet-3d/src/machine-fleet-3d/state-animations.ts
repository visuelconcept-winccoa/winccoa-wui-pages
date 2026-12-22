// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** What the atelier's GLB models play in each state (`Atelier.modelAnimations`): read, and changed from the edit panel. */
import type { MachineDef, ModelAnimations, StateAnimation } from './types.js';

/** The GLB model a machine shows: its own, else its family's; none for a procedural shape or a billboard. */
export function modelRef(m: Pick<MachineDef, 'type' | 'glbUrl' | 'familyGlbUrl'>): string | undefined {
  if (m.type === 'glb' && m.glbUrl) return m.glbUrl;
  return m.type === 'billboard' ? undefined : m.familyGlbUrl || undefined;
}

/** The animations chosen for a model with a mapping, by state; empty when none is. */
export function chosenAnimations(all: ModelAnimations, ref: string, mappingId: string): Record<string, StateAnimation> {
  return all[ref]?.[mappingId] ?? {};
}

/** The same with one state's animation changed (`undefined`: back to the automatic one); what is left empty goes. */
export function withAnimation(
  all: ModelAnimations,
  at: { ref: string; mappingId: string; state: string },
  animation: StateAnimation | undefined
): ModelAnimations {
  const states = { ...chosenAnimations(all, at.ref, at.mappingId) };
  if (animation) states[at.state] = animation;
  else delete states[at.state];
  const mappings = { ...all[at.ref], [at.mappingId]: states };
  if (Object.keys(states).length === 0) delete mappings[at.mappingId];
  const next = { ...all, [at.ref]: mappings };
  if (Object.keys(mappings).length === 0) delete next[at.ref];
  return next;
}
