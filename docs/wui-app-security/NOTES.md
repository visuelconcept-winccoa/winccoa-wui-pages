<!-- SPDX-FileCopyrightText: 2026 VISUEL CONCEPT -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# wui-app-security — business & architecture notes

Tier 3 module: page `/app-security` (element `wui-app-security`) + webserver
backend `/api/app-security` (no manager). Prerequisite: the `wui-para` backend
(`/api/para`) for DP type/instance creation and value writes.

## DP model (validated design)

One DP per module — type `AppSecurity_Module` (Struct, 3 Strings), instance
`AppSecurity_<module>`:

- `.module` — the page id (redundant with the DP name, convenient for queries);
- `.roles` — declaration JSON `{ title: MultiLangString, roles: [{id, label, description?}] }`,
  written by the PROVIDING module (`registerModuleRoles`, best-effort at page
  load) and by the admin page's **Discover** seeding. Both read the SAME
  per-module `app-security.roles.json` fragment (aggregated into the
  `app-security-manifest.json` asset — by wui-toolkit ≥ 0.5.0 at build, formerly by
  the repo's `page-appsec-merge` Vite plugin) —
  there is no central manifest;
- `.assignments` — `{roleId: [group names]}`, written **ONLY** by
  `POST /api/app-security/assignments` (the admin page's save), for the holders
  of `app-security/manage` — see "Writing the assignments" below.

Two elements = two writers with **no contention** (the original single-JSON
idea was rejected for that reason). Role/group direction is role → groups
(many-to-many overall).

## Grant resolution (client `hasRole$` and server guard — identical rules)

1. Role **not assigned** (absent key or empty array) → **granted** to every
   connected user (open by default — deploying the module locks nothing).
2. Assigned → granted when the session user is **OA root** (`UserId 0`) or
   belongs (OA group membership) to **one** of the assigned groups.
3. Assigned + **identity unknown** (identity endpoint unreachable) →
   **denied** (fail closed: an assigned role means the admin opted in).
4. Guard internal error → **fail open** with a server log (an outage of the
   guard must not take the API down).

## Identity & the `_Users`/`_Groups` structure (3.21 — verified live)

- `/me` resolves the **session** user from the webserver's own authentication
  (passport session, basic/OIDC — never client-declared), then the groups from
  the system DPs through `WsjServerGlobal.winccoa` (full `WinccoaManager`).
- **There is NO `_Groups` DP type.** Users and groups are two DP **instances
  of the same `_Users` type**: on the `_Groups` DP, `UserName`/`UserId` carry
  the GROUP names/ids. A user's `_Users.GroupIds` entry is a `;`/`,`-separated
  id list mapped against them.
- Element names are resolved by introspection (`dpTypeGet('_Users')`,
  case-insensitive candidates, classic names as fallback) and each element is
  read in an **isolated** dpGet — one unreadable element degrades that field
  only (never "9399, multiple errors" wholesale). 5 s cache.
- The page's group picker falls back to a direct `_Groups.UserName`/`UserId`
  dpGet when `/groups` is not mounted; failures are logged as
  `[app-security] …` in the browser console.

## Page behaviours

- **No offline latch**: `list()` ensures the DP type exists first (same order
  as `DpJsonStore`), re-attempts the backend on every call; a successful
  list/discover clears the offline flag.
- **Discover seeds INSTALLED modules only.** The static manifest aggregates
  every fragment of the build tree, but a deployment usually ships only a subset
  of pages. `discover()` therefore restricts the catalog to the deployed
  modules: the page-bundle ids referenced by the deployed `menuconfig.json`
  (fragment module id == page-bundle id, cf. INTEGRATION Step 2), plus every
  module of wui-toolkit's deploy registry `wui-deploy.json` — the only list of a
  HEADLESS module (backend only, no menu entry, its routes still enforce its
  roles, and it never self-registers: it has no page). No `AppSecurity_<module>`
  DP is created for a module that is not deployed. When neither the menu nor the
  registry lists a module the restriction is skipped (fail open — tests, an
  older deployment).
- **Stale assignments** (role assigned but no longer declared) are badged, kept,
  and never auto-deleted.
- **Audit**: every `.assignments` write logs one UPDATE row (old/new JSON) into
  `AuditTrail_AppSecurity` via the kit `AuditTrailWriter`.
- The page gates itself with its own `manage` role (assign it first).
- **Anti-lockout** (`src/app-security/lockout.ts`, and again server-side): the
  page never saves an assignment of its own `manage` role that the current user
  would not hold — none of their groups in it: refused with the reason, the
  editor stays open; identity unknown: refused too (nothing proves they keep
  it). Clearing the role (open to all) is always accepted, and OA root
  (`UserId 0`) holds every role whatever the groups, so root can never be
  locked out.
- `manage` revoked live closes an open group editor; a refused or failed write
  shows why (it used to be silent).

## Writing the assignments — `POST /api/app-security/assignments` (0.1.5)

`.assignments` holds the rights of every module, so it has ONE writer, in this
module's own backend (`backend/assignmentsController.ts`), like any module's
sensitive route — before 0.1.5 the page wrote it through the shared
`/api/para/dp/set`, which any connected user (or the PARA page with
`edit-values`) could call to reopen every right.

- **Who calls**: `identityOf` of the shared guard (see "Who calls a route"
  below) — the WebUI token's user, else the webserver session user.
- **Fails CLOSED**, unlike `requireRole`: an unknown caller → 401 (even while
  `manage` is unassigned); no `manage` → 403; an assignment of `manage` its
  author would not hold → 409; the caller's groups or the current assignments
  unreadable → 503 (a token that cannot be checked counts as absent → 401). An outage only stops editing the rights; nothing else depends on it.
- Normalizes (groups trimmed, deduplicated, sorted; a role without groups
  dropped), 404 when `AppSecurity_<module>` does not exist (Discover first),
  writes with `dpSetWait`, forgets the guard's cached assignments.
- **The PARA API refuses** (403, `paraRoute.ts`, predicates in
  `appSecurityGuard.ts`): setting any `AppSecurity_*.assignments` (any form,
  system prefix or config attribute), renaming an `AppSecurity_*` datapoint or
  renaming into one (a forged assignment), deleting one, changing or deleting
  the `AppSecurity_Module` type. Creating them and writing `.module` / `.roles`
  (self-registration) stay open. The two mocks (`mock/api.mjs` of both modules)
  do the same.
- **Still outside**: what does not go through the webserver's API — GEDI or a
  CTRL script, a `dpSet` over the WebSocket by a user whose WinCC OA rights
  allow it (the OA permission layer, independent of the roles), and a DPL
  import (`para/dpl-import`, the ASCII manager imports whatever the file holds).
  Recovery from a lockout made that way: sign in as root, or clear
  `AppSecurity_app-security.assignments` in WinCC OA.
- **Deploy both backends together** (`wui build` does): a page of 0.1.5 against
  an older app-security backend gets 404 on save; an older page against the new
  PARA backend gets 403.

## Who calls a route — the WebUI token (0.1.5)

The dashboard authenticates at the WebSocket layer: a page's HTTP requests carry
no webserver session. Since 0.1.5 the shared guard knows who calls from the
page's **WebUI token**, so the roles hold on the API without the webserver's
HTTP authentication.

- **Server** — `identityOf(req)` (`appSecurityGuard.ts`, copied into every
  backend that protects routes): the user of `Authorization: Bearer <jwt>`,
  verified by the webserver's key store (CTRL `WssJwksKeyStore::decodeToken`,
  the check wui-auth-badge uses), else the passport / basic-auth session user,
  else anonymous. Never a name the client declares (body, query, other header).
  Resolved once per request; a verified token is cached 5 s (a polling page
  costs one CTRL call per period). A token that does not verify, or that cannot
  be checked (logged), counts as absent. `requireRole`, `/me`, the assignments
  route, the fleet-closures and eng-studio checks, the machine-fleet-3d and
  remote-vnc guards all use it — one copy of the token check, no longer three.
- **Client** — `withAuth(init)` / `authHeaders()` of wui-kit
  (`data/auth.ts`) add the logged-in user's token (`TokenService`); nothing
  without a shell (`wui dev`, tests). Every call to a role-checked route sends
  it: para (rename, type change/delete, DPL), process-monitor, tag-importer,
  users, eng-studio, city-drive (and its `/api/rtsp/snapshot` of
  camera-streams), the Fleet's writes (fleet-core → `/api/fleet`), the
  ai-kit's type upgrade, app-security (`/me` through the kit, assignments).
  machine-fleet-3d, remote-vnc and wui-auth-badge already sent it. Open routes
  (`/health`, the shared persistence API of `/api/para`) do not need it.
- **Transition** — `requireRole` still lets an ANONYMOUS caller through when
  the role is assigned (logged `… carries no WebUI token and no session —
  check skipped`), so a page that does not send its token yet keeps working.
  Once every page sends it, the next step is to refuse there (403), as the
  machine-fleet-3d / remote-vnc guards and the assignments route already do:
  watch the log for that line first.
- **Deploy**: the token is read by the guard of 0.1.5 — a module copies the
  guard of the wui-app-security installed in the site; the modules that rely on
  it require `^0.1.5`.

## Pitfalls

- The kit `hasRole$` caches the identity fetch and one `dpConnect` per module
  (shareReplay) — cheap to call from many components.
- `registerModuleRoles` runs under the VISITING user's rights: treat it as a
  hint; the aggregated `app-security-manifest.json` + Discover is the
  authoritative seeding path (both derive from the per-module fragments).
- Menu-entry gating by role is NOT covered (the shell guard only knows
  connected/canEdit/canPublish/canWrite) — page/feature-level gating only.
- **Identity has two client paths**: `/me` first (server-side view); when it is
  unreachable OR answers anonymously (the webserver's HTTP layer has no session
  when server-side auth is disabled — the SPA authenticates at the websocket
  layer), the kit falls back to the SHELL's session user (`WuiUserService`) +
  a direct `_Users`/`_Groups` read. Only when BOTH paths fail does an assigned
  role deny (fail closed).
- **Server-side guard and anonymous requests**: when a request carries
  neither a WebUI token nor a session, `requireRole` SKIPS the check for an
  assigned role (fail open, logged `appSecurityGuard: … check skipped`) during
  the transition above. A page calling a role-checked route without
  `withAuth()` is therefore protected in its UI only. Exceptions that refuse
  already: `POST /api/app-security/assignments` (fails closed) and the
  machine-fleet-3d / remote-vnc guards.
- **Identity is REACTIVE** (`identity$`): cached per SHELL user and re-resolved
  whenever `WuiUserService.user$` emits (login/logout without a SPA reload,
  late user-settings load). `hasRole$` consumes it, so every module's gates
  re-evaluate on a user switch; the page banner subscribes to it too. Never
  cache `identity()` yourself at module scope.

## `wui dev` mock — `mock/api.mjs`

The package ships a mock of `/api/app-security` (`health`, `me`, `groups`), merged by wui-toolkit into
any site that selects or requires the module. `me` answers the fixtures' user (`"user": { "userName" }`,
else `dev`) as an administrator member of three demo groups (Administrateurs, Exploitants, Maintenance),
so every role reads as granted — a page shows all of its features in `wui dev` and in screenshots.
The fixtures' user needs wui-toolkit ≥ 0.20; older toolkits answer `dev`.
