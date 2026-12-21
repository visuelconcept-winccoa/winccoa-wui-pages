# Tag Importer — integration

## Manifest

`libs/wui-tag-importer/package.json` → `wuiPage.backend` (page id `tag-importer`;
the route sources live in `libs/wui-tag-importer/backend/`; wui-toolkit reads this
contract at `wui build`):

```json
"backend": {
  "mount": "/api/tag-importer",
  "routeClass": "TagImporterRoute",
  "routeFile": "tagImporterRoute",
  "files": ["tagImporterController.ts", "tagImporterRoute.ts"],
  "shared": ["@visuelconcept-winccoa/wui-app-security/appSecurityGuard.ts"],
  "notes": ["/api/tag-importer/*"]
}
```

No `managers` — the page needs no dedicated WinCC OA manager. From the project's
site, `npx wui use tag-importer` then `npx wui build prod`: the build bundles the
front end, upserts the menu entry from `menu.fragment.jsonc` into `menuconfig.json`,
generates the module descriptor, copies the two own `files` plus the shared
`appSecurityGuard.ts` (from `libs/wui-app-security/backend/`) into
`<webserver>/src/modules/tag-importer/` and rebuilds the webserver (restart it from
the WinCC OA console). The `src/app-security.roles.json` fragment is **not** merged into
`app-security-manifest.json` by wui-toolkit: the roles self-register when the page is
opened.

## Backend API (`/api/tag-importer`)

All handlers run in the webserver against `WsjServerGlobal.winccoa` (the same
shared API `paraController` uses — `dpTypeCreate` / `dpCreate` / `dpSetWait` /
`dpConnect` / `dpGet`).

| Method | Path           | Role     | Purpose |
|--------|----------------|----------|---------|
| GET    | `/health`      | —        | liveness |
| GET    | `/connections` | `browse` | list `_OPCUAServer` connections (`{name, dp, connected}`) — `name` is the bare server name (reference), `dp` the full DP path (may be system-qualified, e.g. `System1:_Simulator1`) used to browse/read |
| GET    | `/drivers`     | `browse` | manager numbers of the OPC UA client drivers currently RUNNING (`{drivers: number[]}`) |
| GET    | `/dptypes`     | `browse` | existing (non-internal) datapoint types, for "reuse an existing DPType" (`{types: string[]}`) |
| POST   | `/connection`  | `create` | create + register a new connection (`{name?, endpoint, securityPolicy?, messageMode?, user?, password?, managerNumber?}` → `{connection, warnings}`) |
| POST   | `/connection/read`   | `browse` | read a connection's editable config (`{dp}` → `{config:{endpoint,user,securityPolicy,messageMode}}`) |
| POST   | `/connection/update` | `create` | update a connection's config in place (`{dp, endpoint, securityPolicy?, messageMode?, user?, password?}` → `{connection}`; password written only when non-empty) |
| POST   | `/browse`      | `browse` | one browse level of a live server (`{connection,nodeId?,depth?}` — `connection` is the `dp` path → `{nodes}`) |
| POST   | `/apply`       | `create` | create the plan's types/DPs/addresses (`{plan,dryRun}` → `{ok,dryRun,results}`) |

**Connection identity.** `dpNames` may return a connection system-qualified
(`System1:_Simulator1`). The API therefore separates the **bare server name**
(`Simulator1` — used in the address reference and `Config.Servers`) from the
**DP path** (`System1:_Simulator1` — used to browse/read `.Browse.*`/`.State.*`).
Browse must be given the DP path, never the bare name with a blind `_` prefix.

**Create** ports the datapoint side of the ETM `opcua-add-connection`: create
`_OpcUAConnection<n>` (type `_OPCUAServer`), write `Config.*` (ConnInfo
`opc.tcp://…`, AccessInfo, Password blob, Security.Policy/MessageMode, Active,
ReconnectTimer, Separator), append to `_OPCUA<n>.Config.Servers` and trigger
`Command.AddServer`.

**Driver number.** Creation REQUIRES a running OPC UA client driver. The number
is auto-detected — the running OPC UA drivers are read from
`_Connections.Driver.ManNums` intersected with `_Driver<n>.DT === "OPCUAC"`
(exposed via `/drivers`) — or supplied explicitly (`managerNumber`, validated to
be a running OPC UA driver). If none is running, `/connection` returns an error
and **no connection is created** (the physical driver must be started via the
WinCC OA console / Process Monitor — the webserver has no Pmon access to start
it). `_OPCUA<n>` is ensured defensively but not created from scratch.

**Browse** writes a request id to `_<conn>.Browse.GetBranch:_original.._value`
`[requestId, startNode, depth, eventSource]` and correlates the echoed
`Browse.RequestId` on the response DPEs (`DisplayNames`/`NodeIds`/`NodeClasses`/
`DataTypes`/`ValueRanks`/`BrowsePaths`), via `dpConnect` with a 120 s timeout —
ported from the ETM MCP server's `OpcUaConnection.browse`.

**Apply** creates each DPType (`dpTypeCreate` with a `WinccoaDpTypeNode` tree,
`Typeref` = element type 41), each DP (`dpCreate`), then for online imports writes
each address config atomically:

```
<dpe>:_distrib.._type   = 56 (DPCONFIG_DISTRIBUTION_INFO)
<dpe>:_distrib.._driver = <auto-detected OPC UA manager number>
<dpe>:_address.._type   = 16 (DPCONFIG_PERIPH_ADDR_MAIN)
<dpe>:_address.._drv_ident = "OPCUA"
<dpe>:_address.._reference = "<Conn>$$1$1$<NodeId>"     (empty subscription → polling)
<dpe>:_address.._direction = 4 INPUT_POLL | 7 IO_POLL | 1 OUTPUT
<dpe>:_address.._datatype  = 750..768 (OPC UA transformation type)
<dpe>:_address.._subindex  = 0
<dpe>:_address.._internal  = false
<dpe>:_address.._lowlevel  = true
<dpe>:_address.._offset    = 0
<dpe>:_address.._poll_group = <_PollGroup DP, ensured (Active, 1000 ms)>
<dpe>:_address.._active   = true
```

The manager number is auto-detected from `_OPCUA<n>.Config.Servers` (fallback: a
running `_Driver*` with `DT == "OPCUAC"`).

**Type mapping (online).** By default each selected instance's type is CREATED
under a name prefixed with the connection (editable in the review). A plan type
may instead REUSE an existing datapoint type (`reuse`): the type is not created,
and when `extend` is set the model's missing DPEs are appended IN PLACE on the
`dpTypeGet` tree (new subtrees only — existing elements are never retyped or
removed) via `dpTypeChange`. Address configs are written **only on DPEs that
actually exist**, so a reused-without-extend type simply skips the missing leaves.

**Direction.** Each address defaults to IN/OUT (`IO_POLL` 7) and can be set to IN
(`INPUT_POLL` 4) per DPE or in bulk from the review's address list.

## Application Security

Declared in `libs/wui-tag-importer/src/app-security.roles.json` (imported by the
page for `registerModuleRoles`), roles **open until an admin assigns groups**:

- `view` — see the page;
- `import-file` — load/preview a NodeSet2 file (client-side, read-only);
- `browse` — connect to and browse a live server (enforced on `/browse`, `/connections`);
- `create` — the sensitive write (enforced on `/apply` — dry-run included).

The UI gates the page itself (`view`: without it the page says so, reads no
connection and drops an import under way), the source cards and the
apply/dry-run buttons via `hasRole$`; the
backend enforces the same rules with `requireRole(...)` (`appSecurityGuard.ts`),
on the user of the WebUI token the page sends (`withAuth()` of wui-kit, since 0.1.3).

## Prerequisites

- **NodeSet2 import**: none — parsing is entirely client-side.
- **Online import**: a running WinCC OA OPC UA client driver and at least one
  configured `_OPCUAServer` connection (create it in the OPC UA client config
  panel). The connection must be up for browsing to succeed.
- The `/api/para` backend module is a de-facto prerequisite of the app-security
  self-registration (as for every role-gated page).
