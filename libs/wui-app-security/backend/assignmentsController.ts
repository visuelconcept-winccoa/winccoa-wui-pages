// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// -----------------------------------------------------------------------------
// AssignmentsController — the ONLY writer of the role assignments
// -----------------------------------------------------------------------------
//   POST /assignments { module, assignments: { <role>: [<group>, …] } }
//        -> 200 { ok, module, assignments }   written (normalized)
//           400 bad request · 401 caller unknown · 403 no `manage`
//           404 no AppSecurity_<module> datapoint · 409 would lock its author out
//           503 the caller's groups or the current assignments could not be read
//
// `AppSecurity_<module>.assignments` holds the rights of every module: the PARA
// API refuses to write it (paraRoute), this route writes it, for the holders of
// `app-security/manage` only. Unlike `requireRole`, it fails CLOSED: an unknown
// caller, or a check that cannot be made, writes nothing — editing the rights
// waits for the identity service, the rest of the API is untouched. OA root
// always passes, and the anti-lockout refuses an assignment of `manage` its
// author would not hold (the same rule as the page's, src/app-security/lockout.ts).
// -----------------------------------------------------------------------------

import { WsjServerGlobal } from '@winccoa/backend';
import { Request, Response } from 'ultimate-express';

import { AppSecurityIdentity, forgetRoleAssignments, identityOf, roleGranted } from './appSecurityGuard';

export type Assignments = Record<string, string[]>;

/** This module, and the role that lets a user change the assignments. */
export const MANAGE_MODULE = 'app-security';
export const MANAGE_ROLE = 'manage';

const MODULE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ROLE_ID = /^[A-Za-z0-9_.-]{1,64}$/;
const MAX_GROUPS = 256;
const MAX_GROUP_NAME = 128;

/**
 * `{ module, assignments }` checked and normalized: groups trimmed, deduplicated,
 * sorted; a role without groups dropped (open to all).
 */
export function parseAssignmentsRequest(body: unknown): { module: string; assignments: Assignments } | { error: string } {
  const { module, assignments } = (body ?? {}) as { module?: unknown; assignments?: unknown };
  if (typeof module !== 'string' || !MODULE_ID.test(module)) return { error: "'module' must be a module id ([A-Za-z0-9_-])" };
  if (!assignments || typeof assignments !== 'object' || Array.isArray(assignments)) {
    return { error: "'assignments' must be an object { <role>: [<group>, …] }" };
  }
  const out: Assignments = {};
  for (const [role, groups] of Object.entries(assignments as Record<string, unknown>)) {
    if (!ROLE_ID.test(role)) return { error: `role '${role}': not a role id` };
    if (!Array.isArray(groups) || groups.some((group) => typeof group !== 'string')) {
      return { error: `role '${role}': its groups must be a list of names` };
    }
    const names = [...new Set((groups as string[]).map((group) => group.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    if (names.length > MAX_GROUPS || names.some((name) => name.length > MAX_GROUP_NAME)) {
      return { error: `role '${role}': too many groups, or a name too long` };
    }
    if (names.length > 0) out[role] = names;
  }
  return { module, assignments: out };
}

export type Verdict = 'ok' | 'unknown' | 'forbidden' | 'lockout';

/**
 * May `who` write `next` as the assignments of `module`, given the current
 * assignments of this module (`manage`)?
 */
export function verdictOf(who: AppSecurityIdentity, manage: Assignments, module: string, next: Assignments): Verdict {
  if (!who.username && !who.admin) return 'unknown';
  if (!roleGranted(manage, MANAGE_ROLE, who)) return 'forbidden';
  if (module === MANAGE_MODULE && !roleGranted(next, MANAGE_ROLE, who)) return 'lockout';
  return 'ok';
}

const STATUS: Record<Exclude<Verdict, 'ok'>, [number, string]> = {
  unknown: [401, 'who calls is unknown: send the WebUI token (Authorization: Bearer) or sign in to the webserver'],
  forbidden: [403, `forbidden: role '${MANAGE_ROLE}' of '${MANAGE_MODULE}' required`],
  lockout: [409, `refused: you would no longer hold '${MANAGE_ROLE}' of '${MANAGE_MODULE}' (add one of your groups, or clear the role)`]
};

const dpOf = (module: string): string => `AppSecurity_${module}`;

/** The assignments stored for `module` — `{}` when its datapoint does not exist. Throws when unreadable. */
async function readAssignments(module: string): Promise<Assignments> {
  const winccoa = WsjServerGlobal.winccoa;
  if (!winccoa.dpExists(dpOf(module))) return {};
  const raw = (await winccoa.dpGet(`${dpOf(module)}.assignments`)) as unknown;
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (typeof text !== 'string' || text.trim() === '') return {};
  const parsed = JSON.parse(text) as Record<string, unknown>;
  const out: Assignments = {};
  for (const [role, groups] of Object.entries(parsed ?? {})) if (Array.isArray(groups)) out[role] = groups.map(String);
  return out;
}

export class AssignmentsController {
  /** POST /assignments */
  public save = async (req: Request, res: Response): Promise<void> => {
    const parsed = parseAssignmentsRequest(req.body);
    if ('error' in parsed) {
      res.status(400).json({ ok: false, error: parsed.error });
      return;
    }
    let who: AppSecurityIdentity;
    let manage: Assignments;
    try {
      who = await identityOf(req);
      manage = await readAssignments(MANAGE_MODULE);
    } catch (error) {
      console.warn('app-security: assignments not written, the check could not be made:', (error as Error)?.message ?? error);
      res.status(503).json({ ok: false, error: 'the identity or the current assignments could not be read' });
      return;
    }
    const verdict = verdictOf(who, manage, parsed.module, parsed.assignments);
    if (verdict !== 'ok') {
      const [status, error] = STATUS[verdict];
      res.status(status).json({ ok: false, error, reason: verdict });
      return;
    }
    const dp = dpOf(parsed.module);
    try {
      if (!WsjServerGlobal.winccoa.dpExists(dp)) {
        res.status(404).json({ ok: false, error: `no datapoint ${dp}: discover the module first` });
        return;
      }
      await WsjServerGlobal.winccoa.dpSetWait(`${dp}.assignments`, JSON.stringify(parsed.assignments));
    } catch (error) {
      res.status(500).json({ ok: false, error: (error as Error)?.message ?? String(error) });
      return;
    } finally {
      forgetRoleAssignments(parsed.module);
    }
    console.info(`app-security: ${who.username || 'root'} wrote the assignments of ${parsed.module}: ${JSON.stringify(parsed.assignments)}`);
    res.status(200).json({ ok: true, module: parsed.module, assignments: parsed.assignments });
  };
}
