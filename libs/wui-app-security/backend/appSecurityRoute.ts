// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// -----------------------------------------------------------------------------
// AppSecurityRoute
// -----------------------------------------------------------------------------
// Express-style sub-router for the Application Security endpoints: the identity
// (AppSecurityController) and the only writer of the role assignments
// (AssignmentsController). Mounted at "/api/app-security".
// -----------------------------------------------------------------------------

import { Router, json } from 'ultimate-express';

import { AppSecurityController } from './appSecurityController';
import { AssignmentsController } from './assignmentsController';

/**
 * Route definitions for the Application Security API.
 *
 * Endpoints (relative to the "/api/app-security" mount point):
 *   GET /health
 *   GET /me      -> { ok, username, userId, admin, groups[] }
 *   GET /groups  -> { ok, groups: [{ id, name }] }
 *   POST /assignments { module, assignments } -> { ok, module, assignments }
 *        (role app-security/manage; WebUI token or session; anti-lockout)
 */
export class AppSecurityRoute {
  static routes(): Router {
    const router = Router();
    const controller = new AppSecurityController();
    const assignments = new AssignmentsController();

    router.use(json());

    router.get('/health', controller.health);
    router.get('/me', controller.me);
    router.get('/groups', controller.groups);
    router.post('/assignments', assignments.save);

    return router;
  }
}
