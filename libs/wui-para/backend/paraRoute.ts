// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// -----------------------------------------------------------------------------
// ParaRoute
// -----------------------------------------------------------------------------
// Express-style sub-router for the PARA engineering endpoints, backed by
// ParaController. Mounted at "/api/para" in CustomerRoutes.
//
// A JSON body parser is applied to this router so POST handlers can read
// req.body. (The standard dashboard routes are GET-based and do not install a
// global JSON parser.) The body limit is raised to 10mb so large payloads --
// e.g. batch dp/set writes or big type structures -- are not rejected with a
// 413 "request entity too large".
// -----------------------------------------------------------------------------

import { NextFunction, Request, Response, Router, json } from 'ultimate-express';

import { APP_SECURITY_TYPE, isAppSecurityDp, isRoleAssignmentsDpe, requireRole } from './appSecurityGuard';
import { DplController } from './dplController';
import { ParaController } from './paraController';

/**
 * Route definitions for the PARA API.
 *
 * Endpoints (relative to the "/api/para" mount point):
 *   GET    /health
 *   GET    /dptype/:name    -> { typeName, structure }
 *   POST   /dptype/create   body { typeName, structure }
 *   POST   /dptype/change   body { typeName, structure }  (update in place)
 *   POST   /dp/create       body { dpName, dpType }
 *   POST   /dp/set          body { dpeName, value } | { dpeNames, values }
 *   POST   /dp/rename       body { oldName, newName, expectedType? }
 *   DELETE /dp/:name        optional ?dpType= guard
 *   DELETE /dptype/:name
 *   GET    /dpl/health
 *   POST   /dpl/export      body { dps?: string[], dpts?: string[] } -> { contentBase64, … }
 *   POST   /dpl/import      body { fileName, contentBase64 }
 *
 * The /dpl/* routes bridge to the "DplAscii" MSA manager (WCCOAasciiSQLite).
 *
 * The role assignments of every module (`AppSecurity_<module>.assignments`) are NOT
 * written here: `POST /api/app-security/assignments` does, for the holders of
 * `app-security/manage`. This API refuses (403) to set them, to rename or delete an
 * `AppSecurity_*` datapoint, and to change or delete the `AppSecurity_Module` type —
 * any of which would reopen or forge the rights. Creating them, and writing
 * `.module` / `.roles` (a module's self-registration), stay open.
 */
const HTTP_FORBIDDEN = 403;
const APP_SECURITY_WRITER = 'POST /api/app-security/assignments (role app-security/manage)';

/** 403 when `blocked(req)` names what the request would touch of Application Security. */
function protectAppSecurity(blocked: (req: Request) => string | null) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const what = blocked(req);
    if (!what) {
      next();
      return;
    }
    res.status(HTTP_FORBIDDEN).json({ ok: false, error: `forbidden: ${what} — Application Security data, written by ${APP_SECURITY_WRITER} only` });
  };
}

type Body = Record<string, unknown>;
const bodyOf = (req: Request): Body => (req.body ?? {}) as Body;
const param = (req: Request, name: string): string => decodeURIComponent(String(req.params?.[name] ?? ''));

/** The DPEs a dp/set request writes, whichever form it takes. */
function setNames(body: Body): string[] {
  if (body['dpeName'] !== undefined) return [String(body['dpeName'])];
  return Array.isArray(body['dpeNames']) ? body['dpeNames'].map(String) : [];
}

export const appSecurityBlock = {
  set: (req: Request): string | null => setNames(bodyOf(req)).find(isRoleAssignmentsDpe) ?? null,
  rename: (req: Request): string | null =>
    [bodyOf(req)['oldName'], bodyOf(req)['newName']].map((name) => String(name ?? '')).find((name) => name && isAppSecurityDp(name)) ?? null,
  deleteDp: (req: Request): string | null => (isAppSecurityDp(param(req, 'name')) ? param(req, 'name') : null),
  changeType: (req: Request): string | null => (String(bodyOf(req)['typeName'] ?? '').toLowerCase() === APP_SECURITY_TYPE.toLowerCase() ? APP_SECURITY_TYPE : null),
  deleteType: (req: Request): string | null => (param(req, 'name').toLowerCase() === APP_SECURITY_TYPE.toLowerCase() ? APP_SECURITY_TYPE : null)
};

export class ParaRoute {
  static routes(): Router {
    const router = Router();
    const controller = new ParaController();
    const dpl = new DplController();

    router.use(json({ limit: '25mb' }));

    // Application Security: only the PARA-specific mutations are role-gated.
    // dptype/create, dp/create, dp/set and DELETE /dp/:name stay OPEN at the
    // API level on purpose: they are the SHARED persistence API every DP-JSON
    // page store uses (mosaic, ampere, app-security, …) — gating them with
    // PARA's roles would 403 an operator saving another page's data. Those
    // affordances are gated in the PARA UI instead (edit-values role).
    router.get('/health', controller.health);
    router.get('/dptype/:name', controller.getDpType);
    router.post('/dptype/create', controller.createDpType);
    router.post('/dptype/change', protectAppSecurity(appSecurityBlock.changeType), requireRole('para', 'edit-types'), controller.changeDpType);
    router.post('/dp/create', controller.createDp);
    router.post('/dp/set', protectAppSecurity(appSecurityBlock.set), controller.setValue);
    router.post('/dp/rename', protectAppSecurity(appSecurityBlock.rename), requireRole('para', 'edit-values'), controller.renameDp);
    router.delete('/dp/:name', protectAppSecurity(appSecurityBlock.deleteDp), controller.deleteDp);
    router.delete('/dptype/:name', protectAppSecurity(appSecurityBlock.deleteType), requireRole('para', 'edit-types'), controller.deleteDpType);

    router.get('/dpl/health', dpl.health);
    // `view` gates only this PARA-only read: the other read routes (GET /dptype/:name…)
    // are the shared datapoint path of every DpJsonStore page and must stay open.
    router.post('/dpl/export', requireRole('para', 'view'), dpl.export);
    router.post('/dpl/import', requireRole('para', 'dpl-import'), dpl.import);

    return router;
  }
}
