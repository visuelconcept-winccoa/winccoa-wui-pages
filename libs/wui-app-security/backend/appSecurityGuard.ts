// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// -----------------------------------------------------------------------------
// Application Security — server-side role guard (self-contained).
// -----------------------------------------------------------------------------
// Shared by the app-security module AND copied into every backend module that
// protects routes (each page module stays self-contained — no cross-module
// import). Provides:
//
//   identityOf(req)              who calls → { username, userId, admin, groups }
//   identityOfUsername(name)     the same for a user authenticated otherwise
//   listGroups()                 OA group directory ({ id, name }[])
//   requireRole(module, role)    express middleware → 403 when the caller
//                                lacks the role (mirrors the client rules:
//                                unassigned role = open; assigned = group match
//                                or OA root)
//
// Who calls (`identityOf`), in order — never a name the client declares:
//   1. the user of the WebUI token the page sends (`Authorization: Bearer`,
//      `withAuth()` of wui-kit), verified by the webserver's own key store (the
//      CTRL `WssJwksKeyStore::decodeToken`). The dashboard authenticates at the
//      WebSocket layer, so its HTTP requests usually carry no passport session;
//   2. else the webserver's own authentication (passport session / basic auth);
//   3. else anonymous.
// Groups and role assignments are read from the `_Users` / `_Groups` system DPs
// and the `AppSecurity_<module>` DPs through the webserver's shared
// WinccoaManager (WsjServerGlobal), with a short cache. When `@winccoa/backend`
// is unavailable (isolated dev) the guard degrades OPEN for unassigned roles only.
//
// Transition: an ANONYMOUS caller still passes `requireRole` (logged), until
// every page sends its token. Then an assigned role will refuse it, as
// machine-fleet-3d's fleetGuard and remote-vnc's vncGuard already do.
// -----------------------------------------------------------------------------

import { NextFunction, Request, Response } from 'ultimate-express';

/* eslint-disable @typescript-eslint/no-explicit-any */
let winccoa: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  winccoa = require('@winccoa/backend').WsjServerGlobal?.winccoa ?? null;
} catch (error) {
  console.warn('appSecurityGuard: @winccoa/backend unavailable:', (error as Error)?.message ?? error);
}
let ctrl: { WinccoaCtrlScript: any; WinccoaCtrlType: any } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ctrl = require('winccoa-manager');
} catch (error) {
  console.warn('appSecurityGuard: winccoa-manager unavailable (no WebUI token check):', (error as Error)?.message ?? error);
}

const CACHE_MS = 5000;
const HTTP_FORBIDDEN = 403;

export interface AppSecurityIdentity {
  username: string;
  userId: number;
  admin: boolean;
  groups: string[];
}

/** Coerce a (possibly `{value}`-wrapped) dpGet result into a plain array. */
function asArray(raw: unknown): unknown[] {
  const v = raw && typeof raw === 'object' && 'value' in (raw as object) ? (raw as { value: unknown }).value : raw;
  if (Array.isArray(v)) return v;
  return v == null ? [] : [v];
}

async function dpGet(dpes: string[]): Promise<unknown[]> {
  if (!winccoa) return dpes.map(() => []);
  return (await winccoa.dpGet(dpes)) as unknown[];
}

// --- OA user / group directory (cached) --------------------------------------

interface Directory {
  /** username → OA user id. */
  userIds: Map<string, number>;
  /** username → group NAMES. */
  userGroups: Map<string, string[]>;
  /** every group, id → name. */
  groups: { id: number; name: string }[];
}

/**
 * Element names of the user directory, resolved ONCE by introspecting the
 * `_Users` DP TYPE (dpTypeGet) instead of hardcoding them.
 *
 * OA stores users AND groups as two DP INSTANCES of the same `_Users` type:
 * the `_Users` DP holds the users, the `_Groups` DP holds the groups — where
 * `UserName`/`UserId` then carry the GROUP names/ids. So one schema drives
 * both reads (there is no `_Groups` DP type).
 */
interface DirectorySchema {
  userName: string | null;
  userId: string | null;
  userGroupIds: string | null;
}

let schemaCache: DirectorySchema | null = null;

function pickElement(children: { name: string }[], candidates: string[]): string | null {
  for (const cand of candidates) {
    const hit = children.find((c) => c.name.toLowerCase() === cand);
    if (hit) return hit.name;
  }
  return null;
}

function directorySchema(): DirectorySchema {
  if (schemaCache) return schemaCache;
  let users: { name: string }[] = [];
  try {
    users = (winccoa?.dpTypeGet('_Users')?.children ?? []) as { name: string }[];
  } catch (error) {
    console.warn('appSecurityGuard: dpTypeGet(_Users) failed:', (error as Error)?.message ?? error);
  }
  // When introspection yields nothing (type unreadable), fall back to the
  // classic names and let the isolated per-element reads report what fails.
  const noUsers = users.length === 0;
  schemaCache = {
    userName: pickElement(users, ['username', 'name']) ?? (noUsers ? 'UserName' : null),
    userId: pickElement(users, ['userid', 'id']) ?? (noUsers ? 'UserId' : null),
    userGroupIds: pickElement(users, ['groupids', 'groups', 'groupid']) ?? (noUsers ? 'GroupIds' : null)
  };
  console.info(
    `appSecurityGuard: directory schema — _Users type(${users.map((c) => c.name).join(',') || '?'}) → ${JSON.stringify(schemaCache)}`
  );
  return schemaCache;
}

/** dpGet ONE element, isolated (a bad/unreadable element must not sink the rest). */
async function dpGetOne(dpe: string | null, base: string): Promise<unknown[]> {
  if (!dpe || !winccoa) return [];
  try {
    const [value] = (await winccoa.dpGet([`${base}.${dpe}`])) as unknown[];
    return asArray(value);
  } catch (error) {
    console.warn(`appSecurityGuard: dpGet(${base}.${dpe}) failed:`, (error as Error)?.message ?? error);
    return [];
  }
}

let directoryCache: { at: number; value: Directory } | null = null;

async function directory(): Promise<Directory> {
  if (directoryCache && Date.now() - directoryCache.at < CACHE_MS) return directoryCache.value;
  const schema = directorySchema();
  // `_Groups` is a DP INSTANCE of the `_Users` type: its UserName/UserId
  // elements carry the GROUP names/ids (confirmed on 3.21).
  const [userNames, userIds, groupIdsPerUser, groupNames, groupIds] = await Promise.all([
    dpGetOne(schema.userName, '_Users'),
    dpGetOne(schema.userId, '_Users'),
    dpGetOne(schema.userGroupIds, '_Users'),
    dpGetOne(schema.userName, '_Groups'),
    dpGetOne(schema.userId, '_Groups')
  ]);
  const gNames = userDirStrings(groupNames);
  const gIds = groupIds.map(Number);
  const groupById = new Map<number, string>();
  for (const [i, name] of gNames.entries()) {
    // Prefer the real GroupId; fall back to the array index (still lets the
    // picker list the groups even when the id element is absent/unreadable).
    const id = Number.isFinite(gIds[i]) ? gIds[i] : i;
    groupById.set(id, name);
  }

  const names = userDirStrings(userNames);
  const ids = userIds.map(Number);
  const perUser = groupIdsPerUser;
  const value: Directory = { userIds: new Map(), userGroups: new Map(), groups: [] };
  for (const [id, name] of groupById) value.groups.push({ id, name });
  value.groups.sort((a, b) => a.name.localeCompare(b.name));
  for (const [i, name] of names.entries()) {
    value.userIds.set(name, Number.isFinite(ids[i]) ? ids[i] : -1);
    // Each entry lists the user's group ids, semicolon- or comma-separated.
    const rawIds = String(perUser[i] ?? '')
      .split(/[;,]/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    value.userGroups.set(
      name,
      rawIds.map((id) => groupById.get(id) ?? String(id))
    );
  }
  directoryCache = { at: Date.now(), value };
  return value;
}

/** Non-empty strings of a raw element read. */
function userDirStrings(raw: unknown[]): string[] {
  return raw.map(String).filter((s) => s.trim() !== '');
}

/** Every OA user group (admin UI picker). */
export async function listGroups(): Promise<{ id: number; name: string }[]> {
  const dir = await directory();
  return dir.groups;
}

// --- who calls -----------------------------------------------------------------

/** Username from the webserver's own authentication (passport/basic session). */
function sessionUsername(req: Request): string {
  const r = req as any;
  return String(
    r.user?.preferred_username ??
      r.user?.username ??
      r.user?.name ??
      r.session?.passport?.user?.preferred_username ??
      r.session?.passport?.user?.username ??
      r.session?.passport?.user?.name ??
      ''
  );
}

/** The WebUI token of the request (`Authorization: Bearer <jwt>`), '' when none. */
export function bearerToken(req: Request): string {
  const header = (req as any).headers?.['authorization'];
  const value = Array.isArray(header) ? header[0] : header;
  return /^Bearer\s+(\S+)$/i.exec(typeof value === 'string' ? value : '')?.[1] ?? '';
}

let verifyScript: any = null;

/** The user name a WebUI token was issued for, '' when it is not valid (signature, expiry). */
async function decodeWebUiToken(jwt: string): Promise<string> {
  if (!winccoa || !ctrl) return '';
  verifyScript ??= new ctrl.WinccoaCtrlScript(
    winccoa,
    `#uses "classes/wssServer/WebUiHttpEndpoints"
     string main(string jwt)
     {
       WssWebUiToken token = WssJwksKeyStore::decodeToken(jwt);
       return token.isValid() ? token.userName() : "";
     }`,
    'wuiAppSecurityGuardVerifyToken'
  );
  return String((await verifyScript.start('main', [jwt], [ctrl.WinccoaCtrlType.string])) ?? '');
}

/** Verified tokens, for CACHE_MS: a page polling a route costs one CTRL call per period, not per request. */
const tokenCache = new Map<string, { at: number; username: string }>();
const TOKEN_CACHE_MAX = 512;

/** `decodeWebUiToken`, cached. Rejects when the check itself fails (CTRL unavailable). */
async function tokenUsername(jwt: string, decode: (jwt: string) => Promise<string>): Promise<string> {
  const cached = tokenCache.get(jwt);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.username;
  const username = await decode(jwt);
  if (tokenCache.size >= TOKEN_CACHE_MAX) tokenCache.clear();
  tokenCache.set(jwt, { at: Date.now(), username });
  return username;
}

/**
 * Who calls, with `decode` as the token check: the WebUI token's user, else the
 * webserver session user, else anonymous. A token that is invalid, expired, or
 * that cannot be checked (logged) counts as absent. Rejects only when the
 * directory cannot be read.
 */
export async function identityWith(req: Request, decode: (jwt: string) => Promise<string>): Promise<AppSecurityIdentity> {
  const jwt = bearerToken(req);
  if (jwt) {
    let username = '';
    try {
      username = await tokenUsername(jwt, decode);
    } catch (error) {
      console.warn('appSecurityGuard: WebUI token check failed, the session decides:', (error as Error)?.message ?? error);
    }
    if (username) return identityOfUsername(username);
  }
  return identityOfUsername(sessionUsername(req));
}

const identities = new WeakMap<object, Promise<AppSecurityIdentity>>();

/**
 * Who calls, resolved once per request (several guards on one route ask again):
 * the verified WebUI token's user, else the webserver session user, else
 * anonymous (`username: ''`). Never a name the client declares.
 */
export function identityOf(req: Request): Promise<AppSecurityIdentity> {
  let identity = identities.get(req as object);
  if (!identity) {
    identity = identityWith(req, decodeWebUiToken);
    identities.set(req as object, identity);
  }
  return identity;
}

/**
 * Identity + OA groups of a user the caller has ALREADY authenticated (a
 * verified WebUI token, a login provider's check). Never pass a client-declared
 * name here.
 */
export async function identityOfUsername(username: string): Promise<AppSecurityIdentity> {
  if (!username) return { username: '', userId: -1, admin: false, groups: [] };
  const dir = await directory();
  const userId = dir.userIds.get(username) ?? -1;
  return {
    username,
    userId,
    admin: userId === 0, // OA root
    groups: dir.userGroups.get(username) ?? []
  };
}

// --- role assignments + guard --------------------------------------------------

const assignmentsCache = new Map<string, { at: number; value: Record<string, string[]> }>();

function dpFragment(module: string): string {
  return module.replaceAll(/[^A-Za-z0-9_-]/g, '_');
}

/** Role → group names of one module (empty when the DP/element is absent). */
export async function roleAssignments(module: string): Promise<Record<string, string[]>> {
  const cached = assignmentsCache.get(module);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  let value: Record<string, string[]> = {};
  try {
    const [raw] = await dpGet([`AppSecurity_${dpFragment(module)}.assignments`]);
    const s = asArray(raw)[0];
    if (typeof s === 'string' && s.trim() !== '') {
      const parsed = JSON.parse(s) as Record<string, unknown>;
      for (const [role, groups] of Object.entries(parsed)) {
        if (Array.isArray(groups)) value[role] = groups.map(String);
      }
    }
  } catch {
    value = {};
  }
  assignmentsCache.set(module, { at: Date.now(), value });
  return value;
}

/** Forget the cached assignments of `module` (after a write, so the next check reads them). */
export function forgetRoleAssignments(module: string): void {
  assignmentsCache.delete(module);
}

// --- the app-security datapoints, protected from generic writes -----------------

/** DP type of the per-module role datapoints (`AppSecurity_<module>`). */
export const APP_SECURITY_TYPE = 'AppSecurity_Module';
const APP_SECURITY_DP = /^AppSecurity_/i;

/**
 * `System1:Dp.el.sub:_original.._value` → `{ dp: 'Dp', element: 'el.sub' }`: the
 * system prefix and the config attribute dropped.
 */
function dpeParts(name: string): { dp: string; element: string } {
  let rest = String(name ?? '').trim();
  const system = /^([^.:]+):(.*)$/.exec(rest);
  if (system && !system[2].startsWith('_')) rest = system[2];
  const config = rest.indexOf(':');
  if (config !== -1) rest = rest.slice(0, config);
  const dot = rest.indexOf('.');
  return dot === -1 ? { dp: rest, element: '' } : { dp: rest.slice(0, dot), element: rest.slice(dot + 1).replace(/\.+$/, '') };
}

/** Whether `name` (a DP or DPE, system prefix allowed) is one of the `AppSecurity_<module>` datapoints. */
export function isAppSecurityDp(name: string): boolean {
  return APP_SECURITY_DP.test(dpeParts(name).dp);
}

/**
 * Whether `dpe` addresses the role assignments of a module
 * (`AppSecurity_<module>.assignments`, any config attribute). They are written by
 * `POST /api/app-security/assignments` only — the `manage` role, checked there.
 */
export function isRoleAssignmentsDpe(dpe: string): boolean {
  const { dp, element } = dpeParts(dpe);
  return APP_SECURITY_DP.test(dp) && element.toLowerCase() === 'assignments';
}

/** The client-side rules, applied server-side. */
export function roleGranted(assign: Record<string, string[]>, roleId: string, who: AppSecurityIdentity): boolean {
  const groups = assign[roleId];
  if (!groups || groups.length === 0) return true; // open by default
  if (who.admin) return true;
  if (!who.username) return false; // assigned + unknown identity → fail closed
  return groups.some((g) => who.groups.includes(g));
}

/**
 * Express middleware: reject the request (403) when the caller (`identityOf`)
 * lacks `role` of `module`. Usage:
 *   router.post('/upload/init', requireRole('process-monitor', 'deploy'), controller.uploadInit);
 */
export function requireRole(module: string, roleId: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const [assign, who] = await Promise.all([roleAssignments(module), identityOf(req)]);
      if (roleGranted(assign, roleId, who)) {
        next();
        return;
      }
      // The role is assigned and nobody is identified — no WebUI token, no
      // webserver session: a page that does not send its token yet (withAuth()
      // of wui-kit). Let through with a log while the pages adopt it; refusing
      // here comes once they all do.
      if (who.username === '' && !who.admin) {
        console.warn(
          `appSecurityGuard(${module}/${roleId}): ${req.method} ${req.originalUrl ?? req.url} carries no WebUI token and no session — check skipped. The page should send its token (withAuth() of wui-kit).`
        );
        next();
        return;
      }
      res.status(HTTP_FORBIDDEN).json({ ok: false, error: `forbidden: role '${roleId}' of '${module}' required` });
    } catch (error) {
      // Guard failure must not take the API down — log and fail open.
      console.warn(`appSecurityGuard(${module}/${roleId}):`, (error as Error)?.message ?? error);
      next();
    }
  };
}
