// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Who calls, for the web server's routes: the logged-in user's WebUI token.
 *
 * The dashboard authenticates at the WebSocket layer, so a page's HTTP requests
 * carry no webserver session. To let a backend route know who calls, a page
 * sends its token (`Authorization: Bearer <jwt>`); the role guard of
 * wui-app-security (`requireRole`, `identityOf`) verifies it with the
 * webserver's own key store. Send it on every call to a route that checks a
 * role:
 *
 *   fetch('/api/process-monitor/restart', withAuth({ method: 'POST', … }))
 *
 * Without a shell (`wui dev`, tests) there is no token: nothing is added, and
 * the mocks answer anyway. The open routes (`/health`, the shared persistence
 * API of `/api/para`) do not need it.
 */
import { TokenService } from '@wincc-oa/wui-iam-data/token-service.js';
import { container } from 'tsyringe';

/** `{ Authorization: 'Bearer <token>' }` of the logged-in user, `{}` when there is none. */
export function authHeaders(): Record<string, string> {
  try {
    const token = container.resolve(TokenService).getStoredToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/**
 * `init` with the logged-in user's token added to its headers (an
 * `Authorization` the caller set is kept). Headers given as a `Headers` object
 * or as pairs are kept too.
 */
export function withAuth(init: RequestInit = {}): RequestInit {
  const auth = authHeaders();
  if (!auth.Authorization) return init;
  const headers = new Headers(init.headers);
  if (!headers.has('Authorization')) headers.set('Authorization', auth.Authorization);
  return { ...init, headers };
}
