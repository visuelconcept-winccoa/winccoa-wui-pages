<!-- SPDX-FileCopyrightText: 2026 VISUEL CONCEPT -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Securing a module with Application Security roles — integration guide

> **FOR AI AGENTS AND DEVELOPERS.** Apply this guide **whenever you create a
> new page module**, whenever a user asks to "add roles" / "secure" a module,
> and — without being asked — **whenever a change adds or removes a capability
> worth restricting** (an edit mode, a deploy/control action, a signing step,
> a destructive operation…). Role security is part of the feature, not an
> afterthought: adding a sensitive feature without updating the module's role
> declaration and gating leaves it unrestrictable from `/app-security`.

## The model in one paragraph

Each module owns one DP `AppSecurity_<module>` with a `.roles` declaration
(written by the module) and `.assignments` (`{role: [group names]}`, written
only by the admin page). **A role with no assigned group is OPEN to every
connected user** — so declaring roles never breaks anything; it only makes the
capability assignable. Grant resolution: unassigned → granted; assigned →
granted when the session user belongs to one of the groups or is OA root;
assigned + identity unknown → denied (fail closed).

## Step 1 — Choose the roles

Convention: one `view` role (opening the page's data at all) + one role per
**capability**, named by what the USER does, not by implementation:
`edit`, `deploy`, `control`, `sign`, `connect`, `manage`, `dpl-import`…
3–5 roles per module is the sweet spot; don't create one role per button.

## Step 2 — Declare them in a per-module fragment (single source of truth)

Each module owns ONE fragment `libs/wui-<page>/src/app-security.roles.json` —
the single source of truth for its roles (there is **no** central manifest).
MultiLangString labels use the same keys as `ml()` (`en_US.utf8`, `fr.utf8`,
`de.utf8`):

```jsonc
// libs/wui-<page>/src/app-security.roles.json
{
  "module": "<page-id>",                       // the menuconfig page id (wuiPage.routeId), e.g. "ampere"
  "title": { "en_US.utf8": "My Module", "fr.utf8": "Mon module", "de.utf8": "Mein Modul" },
  "roles": [
    { "id": "view", "label": { "en_US.utf8": "View", "fr.utf8": "Consulter", "de.utf8": "Ansehen" } },
    { "id": "edit", "label": { "en_US.utf8": "Edit", "fr.utf8": "Éditer", "de.utf8": "Bearbeiten" },
      "description": { "en_US.utf8": "…", "fr.utf8": "…", "de.utf8": "…" } }
  ]
}
```

## Step 3 — Self-register from the fragment (at page load)

In the page's `connectedCallback`, import the fragment and register it — the
SAME object also feeds the admin's discovery, so there is nothing to keep in
sync:

```ts
import { registerModuleRoles, type AppModuleRoles } from '@visuelconcept-winccoa/wui-kit/data/app-security.js';
import appSecurityRoles from './app-security.roles.json';

registerModuleRoles(appSecurityRoles as AppModuleRoles);
```

Self-registration is best-effort (no-op offline / without write rights); the
admin's **"Discover modules"** seeds modules from the aggregated
`app-security-manifest.json` asset (`/data/dashboard-wc/`) — an aggregate of every
`app-security.roles.json` of the deployment, written by **wui-toolkit ≥ 0.5.0** at
every `wui build` / `wui pack` install from the selected and headless modules (and
served by `wui dev`). With an older toolkit there is no asset: modules are then
seeded by self-registration only, i.e. once their page is visited. Discover only seeds the
deployed modules — those whose page bundle is referenced by the deployed
`menuconfig.json`, plus every module of wui-toolkit's deploy registry
`wui-deploy.json`, headless ones included (this is why the fragment's `module` id
MUST equal the page-bundle id): a manifest entry whose module is not deployed gets
**no** `AppSecurity_<module>` DP. **A module built in another
repository never touches app-security**: it ships its fragment + calls
`registerModuleRoles`, and appears at runtime (first visit) or in Discover once
the site that deploys it is rebuilt (its fragment then lands in the asset).

## Step 4 — Gate the UI

Subscribe once, keep a `@state`, gate the affordances (never unrender data the
`view` role allows):

```ts
@state() private canEdit = true; // open until assigned

this.roleSub = hasRole$('<page-id>', 'edit').subscribe((granted) => {
  this.canEdit = granted;
  if (!granted && this.editing) this.setEditing(false); // drop out of a live session
});
```

Existing gates compose: `.canEdit=${this.canPublish && this.roleEdit}`
(see `wui-process-monitor`). Unsubscribe in `disconnectedCallback`.

## Step 5 — Enforce server-side (modules with a backend)

UI gating is UX, not security. For every sensitive route:

1. Add `"@visuelconcept-winccoa/wui-app-security/appSecurityGuard.ts"` to the module's
   `wuiPage.backend.shared` in `libs/wui-<page>/package.json` (the single source is
   `libs/wui-app-security/backend/appSecurityGuard.ts`; at deploy time it is copied
   into the module's own folder, so each module still ships its own copy — no
   cross-module import at runtime). E.g. `libs/wui-alarms/package.json`:

```json
"backend": {
  "mount": "/api/alarms",
  "routeClass": "AlarmsRoute",
  "routeFile": "alarmsRoute",
  "files": ["alarmsController.ts", "alarmsRoute.ts"],
  "shared": ["@visuelconcept-winccoa/wui-app-security/appSecurityGuard.ts"],
  "notes": ["POST /api/alarms/ack (acknowledge as the session user)", "GET /api/alarms/health"]
}
```

   The module's own route files live in `libs/wui-<page>/backend/`.
2. Wrap the routes:

```ts
import { requireRole } from './appSecurityGuard';
router.post('/deploy', requireRole('<page-id>', 'deploy'), controller.deploy);
```

   A route whose caller is authenticated another way — a login provider's
   backend, which verifies the request's WebUI token itself — resolves the
   identity with `identityOfUsername(<verified user name>)` and applies
   `roleGranted(await roleAssignments('<page-id>'), '<role>', who)` (see
   `libs/wui-auth-badge/backend/badgeAuth.ts`). Never pass a name the client
   sent.
3. **Send the WebUI token from the page** on every call to those routes — the
   dashboard's HTTP requests carry no webserver session, the token is how the
   guard knows who calls:

```ts
import { withAuth } from '@visuelconcept-winccoa/wui-kit/data/auth.js';
await fetch('/api/<page-id>/deploy', withAuth({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body }));
```

   (`wui-kit` `^0.1.3`, `wui-app-security` `^0.1.5` in `dependencies`.) A spec
   that imports such a client without a shell mocks
   `@wincc-oa/wui-iam-data/token-service.js` (and `tsyringe` if nothing else does).

The guard identifies the caller with `identityOf` — the verified WebUI token's
user, else the session user (passport), never client-declared data — applies
the same rules as the client, answers 403, and **fails open on its own errors**
(a guard outage must not take the API down). During the transition it also lets
an anonymous caller (no token, no session) through, logged: a page that forgets
`withAuth()` is protected in its UI only (NOTES.md, "Who calls a route").

## Step 6 — Verify

- `npm test` (repo root) = 0 errors; `npx wui build prod` OK on a site.
- In `/app-security` → **Discover modules** lists the module and its roles
  (`/data/dashboard-wc/app-security-manifest.json` contains its fragment).
- Assign a role to a group you are NOT in → the affordance locks, the API
  answers 403; unassign → everything opens again (no reload needed — live).

## Maintenance rules (the "automatic" part)

- **New sensitive capability ⇒ new/updated role** in the SAME change:
  the module's `app-security.roles.json` fragment (Steps 2–3) + gating (Steps 4–5).
  No central manifest to keep in sync anymore.
- **Removed capability ⇒ remove the role** from the fragment; never delete its
  assignment programmatically (the admin page shows it as *stale* and the admin
  decides).
- **Never rename a role id silently** — a rename is remove + add: existing
  assignments do not follow. Say so in the commit message.
- **Never write `.assignments` from a module** — that element belongs to the
  admin page only, through `POST /api/app-security/assignments` (role
  `manage`); `/api/para` refuses it (403), and refuses to rename or delete an
  `AppSecurity_*` datapoint.
