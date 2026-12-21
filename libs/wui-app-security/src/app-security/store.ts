// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Data access for the Application Security page.
 *
 * Reads every `AppSecurity_<module>` datapoint (declaration + assignments),
 * persists ONLY the `.assignments` element (the declaration belongs to the
 * providing module / the "Discover" seeding), and traces every assignment
 * change into a GxP audit trail (`AuditTrail_AppSecurity`). Falls back to an
 * in-memory catalog built from the static manifest when the backend is
 * unreachable (offline flag, like every page store).
 */
import { OaRxJsApi } from '@etm-professional-control/oa-rx-js-api';
import { WuiDpeService } from '@wincc-oa/wui-data-selector-data/wui-dpe/wui-dpe.service.js';
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import { firstValueFrom } from 'rxjs';
import { container } from 'tsyringe';
import { AuditTrailWriter } from '@visuelconcept-winccoa/wui-kit/data/audit-trail.js';
import { authHeaders } from '@visuelconcept-winccoa/wui-kit/data/auth.js';
import {
  APP_SECURITY_TYPE,
  appSecurityDp,
  ensureAppSecurityType,
  upsertModuleRoles,
  type AppModuleRoles,
  type AppRoleAssignments,
  type AppRoleDeclaration
} from '@visuelconcept-winccoa/wui-kit/data/app-security.js';

/** The only writer of the assignments (role app-security/manage, checked server-side). */
const ASSIGNMENTS_URL = '/api/app-security/assignments';
const GROUPS_URL = '/api/app-security/groups';

/** How a save ended: written, or why not. */
export type SaveResult = 'ok' | 'forbidden' | 'lockout' | 'unknown-identity' | 'failed';

/** The backend's refusal, as a SaveResult. */
async function refusalOf(res: Response): Promise<SaveResult> {
  if (res.status === 409) return 'lockout';
  if (res.status === 401) return 'unknown-identity';
  if (res.status === 403) return 'forbidden';
  return 'failed';
}

/**
 * Aggregated per-module role catalog — served (dev) / emitted (build) at the
 * public config prefix by the `page-appsec-merge` Vite plugin from every
 * module's own `src/app-security.roles.json` fragment. Replaces the former
 * hand-maintained central manifest: adding or extending a module never touches
 * app-security. Truly external modules (built from another repository and absent
 * from this asset) are still discovered at runtime via `registerModuleRoles`.
 *
 * Fixed public path (same convention as `menuconfig.json`) rather than an
 * `import.meta.url`-relative URL: the page bundle is served from source in the
 * dev server (so a relative URL would resolve under the lib's `src/`, which the
 * plugin does not serve), while the plugin serves/emits this exact absolute path
 * in both dev and production.
 */
const MANIFEST_URL = '/data/dashboard-wc/app-security-manifest.json';

/** Deployed menu — the authoritative runtime list of INSTALLED page bundles. */
const MENU_URL = '/data/dashboard-wc/menuconfig.json';

/**
 * wui-toolkit's deploy registry: every deployed module, HEADLESS ones included —
 * a backend-only module has no menu entry, yet its routes enforce its roles.
 */
const DEPLOY_REGISTRY_URL = '/data/dashboard-wc/wui-deploy.json';

async function fetchManifest(): Promise<AppModuleRoles[]> {
  try {
    const res = await fetch(MANIFEST_URL);
    if (!res.ok) return [];
    const body = (await res.json()) as unknown;
    return Array.isArray(body) ? (body as AppModuleRoles[]) : [];
  } catch {
    return [];
  }
}

/** Page-bundle ids (`pages/<id>.js`) referenced by the deployed menu, walking nested entries/children. */
async function fetchMenuPageIds(): Promise<string[]> {
  try {
    const res = await fetch(MENU_URL);
    if (!res.ok) return [];
    const menu = (await res.json()) as { entries?: unknown };
    const ids: string[] = [];
    const walk = (entries: unknown): void => {
      if (!Array.isArray(entries)) return;
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const module = (entry as { module?: unknown }).module;
        const match = typeof module === 'string' ? /\/pages\/([^/]+)\.js$/.exec(module) : null;
        if (match) ids.push(match[1]);
        walk((entry as { entries?: unknown }).entries);
        walk((entry as { children?: unknown }).children);
      }
    };
    walk(menu.entries);
    return ids;
  } catch {
    return [];
  }
}

/** Module ids of wui-toolkit's deploy registry — headless modules included; none without the registry. */
async function fetchRegistryModuleIds(): Promise<string[]> {
  try {
    const res = await fetch(DEPLOY_REGISTRY_URL);
    if (!res.ok) return [];
    const registry = (await res.json()) as { modules?: unknown };
    if (!Array.isArray(registry.modules)) return [];
    return registry.modules
      .map((module) => (module && typeof module === 'object' ? (module as { id?: unknown }).id : undefined))
      .filter((id): id is string => typeof id === 'string');
  } catch {
    return [];
  }
}

/**
 * The installed modules: the page bundles of the deployed menu, plus every module
 * of wui-toolkit's deploy registry (a HEADLESS module — backend only, required by
 * another page — has no menu entry, yet its routes enforce its roles). Role-fragment
 * module ids equal their page-bundle ids (docs/wui-app-security/INTEGRATION.md), so
 * this set tells which catalog modules are deployed. Null when neither source
 * lists any — callers must then NOT restrict (fail open, e.g. dev server).
 */
async function fetchInstalledPageIds(): Promise<Set<string> | null> {
  const [menu, registry] = await Promise.all([fetchMenuPageIds(), fetchRegistryModuleIds()]);
  const ids = new Set([...menu, ...registry]);
  return ids.size > 0 ? ids : null;
}

/** One module row of the catalog (declaration + current assignments). */
export interface ModuleEntry {
  module: string;
  dp: string;
  title: MultiLangString | null;
  roles: AppRoleDeclaration[];
  assignments: AppRoleAssignments;
}

/** An OA user group (admin picker). */
export interface OaGroup {
  id: number;
  name: string;
}

/** Coerce a (possibly `{value}`-wrapped) dpGet result into a plain array. */
function toArray(raw: unknown): unknown[] {
  const v = raw && typeof raw === 'object' && 'value' in (raw as object) ? (raw as { value: unknown }).value : raw;
  if (Array.isArray(v)) return v;
  return v == null ? [] : [v];
}

function extractString(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const found = extractString(item);
      if (found) return found;
    }
    return '';
  }
  if (raw && typeof raw === 'object') return extractString((raw as { value?: unknown }).value);
  return '';
}

function parseDeclaration(json: string): { title: MultiLangString | null; roles: AppRoleDeclaration[] } {
  try {
    const parsed = JSON.parse(json) as { title?: MultiLangString; roles?: unknown };
    const roles = Array.isArray(parsed.roles)
      ? (parsed.roles as AppRoleDeclaration[]).filter((r) => r && typeof r.id === 'string')
      : [];
    return { title: parsed.title ?? null, roles };
  } catch {
    return { title: null, roles: [] };
  }
}

function parseAssignments(json: string): AppRoleAssignments {
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    const out: AppRoleAssignments = {};
    for (const [role, groups] of Object.entries(parsed)) {
      if (Array.isArray(groups)) out[role] = groups.map(String);
    }
    return out;
  } catch {
    return {};
  }
}

export class AppSecurityStore {
  /** True when running without a writable backend (in-memory fallback). */
  offline = false;

  private readonly api = this.resolveApi();
  private readonly dpe = this.resolveDpe();
  private readonly audit = new AuditTrailWriter({ dpName: 'AuditTrail_AppSecurity', itemType: 'AppSecurity' });
  private memory: ModuleEntry[] | null = null;
  private manifestCache: AppModuleRoles[] | null = null;

  /**
   * Every declared module, sorted by module id. Re-attempts the backend on
   * every call (NO offline latch — a transient failure or a not-yet-created
   * DP type must not stick the page in offline mode; Refresh recovers).
   */
  async list(): Promise<ModuleEntry[]> {
    const api = this.api;
    const dpe = this.dpe;
    if (!api || !dpe) return this.mem();
    try {
      // The type only exists after the first registration/discover — create it
      // first (like DpJsonStore) so listing a fresh system doesn't throw.
      if (!(await ensureAppSecurityType())) {
        this.offline = true;
        return this.mem();
      }
      const names = await firstValueFrom(dpe.listDatapoints(APP_SECURITY_TYPE));
      const out: ModuleEntry[] = [];
      for (const dp of names) {
        const [moduleRaw, rolesRaw, assignRaw] = (await firstValueFrom(
          api.dpGet([`${dp}.module`, `${dp}.roles`, `${dp}.assignments`])
        )) as unknown[];
        const module = extractString(moduleRaw) || this.idFromDp(dp);
        const decl = parseDeclaration(extractString(rolesRaw));
        out.push({ module, dp, title: decl.title, roles: decl.roles, assignments: parseAssignments(extractString(assignRaw)) });
      }
      out.sort((a, b) => a.module.localeCompare(b.module));
      this.offline = false;
      this.memory = null;
      return out;
    } catch {
      this.offline = true;
      return this.mem();
    }
  }

  /**
   * Persist one module's assignments through `POST /api/app-security/assignments` —
   * their only writer, which checks `manage` and the anti-lockout server-side (the
   * PARA API refuses them). Audited: one UPDATE row per save. Offline (demo catalog),
   * kept in memory; a write that fails is never pretended done.
   */
  async saveAssignments(entry: ModuleEntry, next: AppRoleAssignments): Promise<SaveResult> {
    const oldJson = JSON.stringify(entry.assignments);
    if (oldJson === JSON.stringify(next)) return 'ok';
    if (this.offline) {
      entry.assignments = next;
      return 'ok';
    }
    try {
      const res = await fetch(ASSIGNMENTS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ module: entry.module, assignments: next })
      });
      if (!res.ok) return refusalOf(res);
      const body = (await res.json().catch(() => ({}))) as { assignments?: AppRoleAssignments };
      const written = body.assignments ?? next;
      void this.audit.write({ action: 'UPDATE', item: appSecurityDp(entry.module), oldval: oldJson, newval: JSON.stringify(written) });
      entry.assignments = written;
      return 'ok';
    } catch {
      return 'failed';
    }
  }

  /**
   * Seed/refresh the declaration of every INSTALLED catalog module. Returns how
   * many succeeded. The static manifest aggregates every module of the build
   * tree, including pages that were pruned from this deployment — seeding those
   * would create `AppSecurity_<module>` DPs for modules that are not installed,
   * so the catalog is restricted to the page bundles the deployed menu
   * references. When the menu is unreadable the restriction is skipped rather
   * than blocking the seeding (fail open — same spirit as the guard rules).
   */
  async discover(manifest?: AppModuleRoles[]): Promise<number> {
    const catalog = manifest ?? (await this.manifest());
    const installed = await fetchInstalledPageIds();
    const list = installed == null ? catalog : catalog.filter((decl) => installed.has(decl.module));
    let ok = 0;
    for (const decl of list) {
      if (await upsertModuleRoles(decl)) ok += 1;
    }
    // A working seeding proves the backend is writable — clear the offline flag.
    if (ok > 0) {
      this.offline = false;
      this.memory = null;
    } else {
      this.offline = true;
    }
    return ok;
  }

  /**
   * OA group directory. Primary source: the app-security backend (server-side
   * read of `_Groups`). Fallback when that module is not deployed yet: read
   * `_Groups.GroupName` directly over the page's own datapoint connection —
   * the picker keeps working, only the session-identity endpoint is missing.
   */
  async groups(): Promise<OaGroup[] | null> {
    try {
      const res = await fetch(GROUPS_URL);
      if (res.ok) {
        const body = (await res.json()) as { ok?: boolean; groups?: OaGroup[]; error?: string };
        if (body.ok !== false && Array.isArray(body.groups) && body.groups.length > 0) return body.groups;
        console.info(`[app-security] ${GROUPS_URL} answered but lists no group`, body.error ?? '');
      } else {
        console.info(`[app-security] ${GROUPS_URL} → HTTP ${res.status} (backend module not mounted?)`);
      }
    } catch (error) {
      console.info(`[app-security] ${GROUPS_URL} unreachable:`, (error as Error)?.message ?? error);
    }
    return this.groupsViaDp();
  }

  // --- internals -------------------------------------------------------------

  /**
   * Direct `_Groups` read (frontend fallback). Null when unreadable.
   * `_Groups` is a DP INSTANCE of the `_Users` type: its UserName/UserId
   * elements carry the GROUP names/ids.
   */
  private async groupsViaDp(): Promise<OaGroup[] | null> {
    const api = this.api;
    if (!api) return null;
    try {
      const res = toArray(await firstValueFrom(api.dpGet(['_Groups.UserName', '_Groups.UserId'])));
      const names = toArray(res[0]).map(String).filter((n) => n.trim() !== '');
      const ids = toArray(res[1]).map(Number);
      const out = names.map((name, i) => ({ id: Number.isFinite(ids[i]) ? ids[i] : i, name }));
      out.sort((a, b) => a.name.localeCompare(b.name));
      if (out.length === 0) console.info('[app-security] direct _Groups read returned no name');
      return out.length > 0 ? out : null;
    } catch (error) {
      console.info('[app-security] direct _Groups read failed:', (error as Error)?.message ?? error);
      return null;
    }
  }

  /**
   * Aggregated per-module catalog. Caches only a NON-empty result, so a
   * transient fetch failure (→ `[]`) is retried on the next call instead of
   * latching the page empty — consistent with the "no offline latch" rule of
   * {@link list}.
   */
  private async manifest(): Promise<AppModuleRoles[]> {
    if (this.manifestCache && this.manifestCache.length > 0) return this.manifestCache;
    const fetched = await fetchManifest();
    if (fetched.length > 0) this.manifestCache = fetched;
    return fetched;
  }

  private async mem(): Promise<ModuleEntry[]> {
    this.offline = true;
    if (!this.memory) {
      const manifest = await this.manifest();
      this.memory = manifest.map((decl) => ({
        module: decl.module,
        dp: appSecurityDp(decl.module),
        title: decl.title,
        roles: decl.roles,
        assignments: {}
      }));
    }
    return this.memory;
  }

  private idFromDp(dp: string): string {
    const bare = dp.includes(':') ? dp.slice(dp.indexOf(':') + 1) : dp;
    return bare.startsWith('AppSecurity_') ? bare.slice('AppSecurity_'.length) : bare;
  }

  private resolveApi(): OaRxJsApi | null {
    try {
      return container.resolve<OaRxJsApi>(OaRxJsApi);
    } catch {
      return null;
    }
  }

  private resolveDpe(): WuiDpeService | null {
    try {
      return container.resolve<WuiDpeService>(WuiDpeService);
    } catch {
      return null;
    }
  }
}
