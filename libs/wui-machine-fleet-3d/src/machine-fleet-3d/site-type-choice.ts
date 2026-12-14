// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The "Type" list of the symbol dialog (winccoa-fra-msp-stma#433): the machine types of the site (as the site serves
 * them with its machines, data/site-symbols.ts), then the representations of the module. A type of the site chosen
 * shows the symbol as that type — its label, its 3D model — on the generic form ('cabinet', as the site's export);
 * a representation chosen removes it. Only this symbol, in this atelier, changes: the site's settings never do. No
 * dependency on the UI, tested by site-type-choice.spec.ts.
 */
import type { MachineDef, MachineType, SiteMachineType } from '@visuelconcept-winccoa/wui-fleet-core/types.js';

/** Value of a type of the site in the list, before its code. */
export const SITE_TYPE_PREFIX = 'site:';
/** Representation of a symbol shown as a type of the site: the generic form, as the site's export gives it. */
export const SITE_TYPE_FORM: MachineType = 'cabinet';

/** The site's types offered, the symbol's own first when the site no longer serves it (kept, not lost on opening). */
export function siteTypeOptions(siteTypes: readonly SiteMachineType[], current?: SiteMachineType): SiteMachineType[] {
  const out = siteTypes.filter((t, i) => t.key && siteTypes.findIndex((x) => x.key === t.key) === i);
  return current && !out.some((t) => t.key === current.key) ? [current, ...out] : out;
}

/** The value the list shows for a symbol. */
export function typeChoiceValue(m: Pick<MachineDef, 'type' | 'siteType'>): string {
  return m.siteType ? `${SITE_TYPE_PREFIX}${m.siteType.key}` : m.type;
}

/** The change a value picked in the list makes to the symbol (nothing for a type no longer offered). */
export function typeChoicePatch(value: string, options: readonly SiteMachineType[]): Partial<MachineDef> {
  if (!value.startsWith(SITE_TYPE_PREFIX)) return { type: value as MachineType, siteType: undefined };
  const key = value.slice(SITE_TYPE_PREFIX.length);
  const t = options.find((x) => x.key === key);
  return t ? { type: SITE_TYPE_FORM, siteType: { key: t.key, label: t.label, model: t.model } } : {};
}
