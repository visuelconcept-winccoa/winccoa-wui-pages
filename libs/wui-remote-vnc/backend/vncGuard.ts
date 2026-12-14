// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// -----------------------------------------------------------------------------
// vncGuard — the Application Security roles of remote-vnc, enforced server-side
// -----------------------------------------------------------------------------
// Roles of module `remote-vnc` (src/app-security.roles.json): `view` (list),
// `connect` (open sessions), `edit` (manage the connection list). Same rules as
// everywhere (appSecurityGuard.ts, copied next to this file at deploy time from
// wui-app-security): a role no admin assigned is OPEN; an assigned role is
// granted to its groups' members and to OA root.
//
// Who calls — `requestIdentity(req)`, the shared guard's `identityOf`: the user
// of the WebUI token the page sends (`Authorization: Bearer`, verified by the
// webserver's key store), else the passport / basic-auth session user. Never a
// name the client declares.
//
// Difference with `requireRole`: when NO identity can be established and the
// role IS assigned, the request is refused (the model's "assigned + unknown
// identity → denied") — `requireRole` still lets it through while the pages
// adopt the token; here, that would let anyone open a VNC session by omitting
// the header. An unassigned role stays open whatever the identity, so nothing
// changes until an admin assigns groups. Like `requireRole`, a failure of the
// guard itself (directory or assignments unreadable) is logged and fails open.
// -----------------------------------------------------------------------------

import { NextFunction, Request, Response } from 'ultimate-express';

import { AppSecurityIdentity, identityOf, roleAssignments, roleGranted } from './appSecurityGuard';

export const MODULE_ID = 'remote-vnc';
export type VncRole = 'view' | 'connect' | 'edit';

const HTTP_FORBIDDEN = 403;

/**
 * The verified identity of the caller (WebUI token, else webserver session),
 * anonymous when there is none — `identityOf` of the shared guard, resolved once
 * per request. Rejects only when the user directory cannot be read.
 */
export const requestIdentity = (req: Request): Promise<AppSecurityIdentity> => identityOf(req);

/** Whether `who` holds at least one of `roles` (the module's current assignments). */
export async function holdsRole(who: AppSecurityIdentity, roles: readonly VncRole[]): Promise<boolean> {
  const assignments = await roleAssignments(MODULE_ID);
  return roles.some((role) => roleGranted(assignments, role, who));
}

/**
 * Express middleware: 403 unless the caller holds one of `roles` of remote-vnc.
 *   router.get('/connections', requireVncRole('view', 'connect'), controller.list);
 */
export function requireVncRole(...roles: VncRole[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    let granted: boolean;
    try {
      granted = await holdsRole(await requestIdentity(req), roles);
    } catch (error) {
      console.warn(`vncGuard(${roles.join('|')}): check failed, let through:`, (error as Error)?.message ?? error);
      next();
      return;
    }
    if (granted) {
      next();
      return;
    }
    res.status(HTTP_FORBIDDEN).json({
      ok: false,
      error: 'forbidden',
      message: `role ${roles.map((role) => `'${role}'`).join(' or ')} of '${MODULE_ID}' required`
    });
  };
}
