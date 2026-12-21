# wui-para — implementation notes

Read this (and `README.md` + `INTEGRATION.md`) **before editing** the PARA page
or its backend. It records the non-obvious contracts and assumptions.

## Page shape

`para.ts` is a two-tab shell under a shared header:
- Tab 0 **Modèle (Types)** (model — types) → `wui-para-type-editor`.
- Tab 1 **Instances & valeurs** (instances & values) → `wui-para-nav` (Type→DP→element tree) +
  `wui-para-detail` (live values + `wui-para-config-detail`).

The tabs are selected **by key** (iX 5, runtime 2.0.1): each `ix-tab-item` carries
a `tab-key`, `ix-tabs` is driven by `activeTabKey` and reports `tabChange` (detail =
the key). The iX 4 `selected` index / `selectedChange` no longer exist — a template
still using them type-checks but leaves the tabs dead.

Both tab bodies stay mounted; the inactive one is hidden with a `.hidden`
class (so editor drafts and tree state survive tab switches). The header hosts
`wui-para-ai-assistant`; the page passes it a `contextSummary` and handles its
`wui:applytype` event by switching to tab 0 and pushing the proposal into the
editor.

## DP-type editor — `dpTypeChange` rename contract

The editor keeps a working tree of `EditorNode`s. Each node remembers the name
it was **loaded** with (`origName`, `null` for nodes the user just added). On
save:
- **New type** → `POST /api/para/dptype/create` (`name` only).
- **Existing type** → `POST /api/para/dptype/change` (updates in place, keeping
  existing datapoints). For each node still carrying an `origName` we send
  `name = origName` and, if it changed, `newName = current name`; new nodes send
  `name` only; removed nodes are simply absent. This mirrors
  `libs/wui-para/backend/paraTypeNode.ts` → `WinccoaDpTypeNode(name, type, refName, children, newName)`.

The element-type catalog (`para-element-types.ts`) is the single source of
truth; its names MUST match the backend `ELEMENT_TYPE_MAP` keys. v1 keeps the
**root as `Struct`** (scalar-root types are a later enhancement) and does **not**
reorder elements.

## AI assistant — proposal-only, read-only MCP

`para-ai-assistant.ts` reuses `@visuelconcept-winccoa/wui-ai-kit` (`askAi`,
`renderMarkdown`, `mf-ai-config-dialog`) and sends every prompt with
**`mcpMode: 'read-only'`**: it gets the project's *configured* MCP servers, minus
every mutating tool. The user always applies/saves changes themselves via the
editor. The system prompt + JSON proposal contract live in `para-ai-context.ts`.

The filtering is in the **manager** (`gatherMcpTools`), not in the page, and that
placement is the guarantee: a tool that is never declared to the model cannot be
called, whereas a page-side rule is one prompt away from being ignored. A tool is
kept when its MCP `annotations.readOnlyHint` says so, and — when the server sends
no annotation — when its name does not read like a mutation (`set`, `create`,
`delete`, `start`, …). The heuristic is deliberately over-cautious: dropping a
harmless tool costs a capability, keeping a mutating one costs the guarantee.

This replaced the earlier `mcpServers: []`, which bought the same safety by
having no tools at all — at the price of an assistant that could not check
anything, and had to be told never to propose a datapoint name. A page can still
pass `mcpServers: []` for a genuinely tool-free prompt.

Both `mcpServers` and `mcpMode` are per-call overrides carried by
`wui-ai-kit/data/ai-store.ts` (`AskAiOptions`) and forwarded by
`libs/wui-ai-kit/backend/aiController.ts`. **They take effect only after the webserver is
rebuilt/restarted**; until then the guarantee falls back to the system prompt alone.

`webSearch`, `effort`, `maxTokens` and `maxToolRounds` ride the same three-layer path
(`AskAiOptions` → bridge → `resolveOverrides` in the manager), so a page can send
`webSearch: false` for a project-only prompt, `effort: 'low'` for a latency-bound one,
a larger `maxTokens` when it expects a big proposal, or more `maxToolRounds` when its
prompts explore the project deeply. All four default from the
`AI_Assistant_Config` DP — web search **on**, effort **`medium`**, budget **32768**,
tool rounds **12** —
and the manager only sends each field to providers whose API accepts it (web search:
Anthropic, Gemini; effort: Anthropic, OpenAI o-series; budget: Anthropic, Gemini),
because a field a model does not know is a provider 400 rather than a silent no-op.

The budget is the one that bites in practice: a proposal that runs past it comes back
cut mid-object, which used to surface as an answer that simply had no applicable JSON
block. The manager now detects the provider's own truncation signal (`max_tokens` /
`finish_reason: length` / `MAX_TOKENS`), appends a note to the answer and returns
`truncated: true`, so a page can say why instead of staying mute.

The tool-round ceiling is the other one, and it used to bite much harder: when the
agentic loop ran out of rounds the manager returned the bare string *"(limite
d'itérations d'outils atteinte)"* — every tool result of the prompt thrown away, the
user left with nothing after a minute of work. The loop now spends its **last round
with tool USE forbidden** (`tool_choice: none` on Anthropic and OpenAI/Mistral,
`functionCallingConfig.mode: NONE` on Gemini; the declarations stay, or the `tool_use`
blocks already in the history would be orphaned) and hands the model a wrap-up notice
with the last tool results. The model therefore answers from what it gathered, the
answer carries a note saying so, and the reply sets `toolLimit: true`. Raising
`maxToolRounds` buys depth of exploration — never the answer itself.

### The token meter

Every provider reports what a call consumed, so the manager normalises the three
dialects into one shape (`AiUsage`: `tokensIn`, `tokensOut`, `tokensCached`, `rounds`)
and accumulates it round by round. **Summing the rounds is not double counting**: each
round re-sends the whole conversation, and that repetition is exactly what the provider
bills — which is also the point the number makes to the user, since one extra tool round
makes the next input bigger. Anthropic reports `input_tokens` as the *uncached remainder
only*, so the cached and cache-written parts are added back to get the prompt the model
actually read; Gemini counts thinking in a field of its own, next to the candidates.

The total travels twice, and the same shape both times: **live** on the progress
datapoint, as a single `usage` event the manager rewrites in place (a counter, not a
step — one line per round would push the real steps out of the capped payload), and
**final** on the reply as `usage`. So a page shows the running cost while the loop
turns, the per-answer cost once it lands, and — by summing its answers — what the whole
conversation has spent. `formatTokens` keeps counts exact below 10 000 and switches to
thousands above, because the last three digits of a live counter are unreadable.

## DPL ASCII import/export

Frontend: checkboxes on type/DP rows in `wui-para-nav` build a selection;
`para-dpl.ts` POSTs to `/api/para/dpl/{export,import}` and streams the `.dpl`
download / uploads the chosen file as base64. The import and export buttons
carry **separate** busy flags (`dplImportBusy` / `dplExportBusy` in `para.ts`)
so each button spins only for its own operation (both stay disabled while
either runs).

The same tick selection doubles as the **multi-delete** selection: a trashcan
button on the selection row (UI-gated by `edit-values`, like the single-DP
actions) opens `wui-para-dp-dialog` in `delete-multi` mode, which DELETEs the
ticked DPs one by one (`/api/para/dp/:name?dpType=`; the type guard is looked
up in the loaded tree and omitted when unknown — the backend accepts a
guard-less delete). Failed targets stay listed for retry; the dialog reports
`deletedDps` in `wui:done` so the page prunes them from the nav selection
(`removeFromExportSelection`). Ticked DP-types are ignored by the delete —
type deletion stays in the model tab.

Backend: `dplController.ts` bridges HTTP → the **`DplAscii`** MSA service
(`libs/wui-para/managers/dplAscii/index.js`), which shells out to **`WCCOAasciiSQLite`**
(`child_process.execFile`) in the project context.

- **Import** mirrors the proven reference command
  (`WCCOAasciiSQLite -currentproj -in <file>`).
- **Export** uses the ASCII manager's own object filters (verified against
  WinCC OA **3.21** `WCCOAasciiSQLite -help`, and run against the live project):
  `WCCOAasciiSQLite -currentproj -out <file> [-filterDpType <T>]… [-filterDp <dp>]…`
  - `-filterDpType <T>` → the type **definition + all its datapoints** (works
    even for a type with **no** instances). This is the "definition + instances".
  - `-filterDp <dp>` → restricts the datapoint output to that DP. The full type
    list is still emitted (standard ASCII dump), so a DP-only export stays
    self-contained/importable. The DP name may carry the `System:` prefix or not.
  - Both flags repeat and combine (union).
  ⚠️ The earlier `-yfile` guess was **wrong** (3.21 rejects it: "unknown option").
  The command is centralized in `dplAscii/index.js` (`ASCII_MANAGER` + the
  `runAscii([...])` args).

Deployment: `npx wui build prod` from the project's site (manifest-driven:
`package.json#wuiPage.backend`). It copies the para backend files
(incl. `dplController.ts`) + the machine-fleet-3d `aiController.ts` (when selected) and rebuilds
the webserver. Then in pmon: **restart `customer-webserver`** so `/api/para/dpl/*`
mounts, start the **`dplAscii`** manager (registered by the build). Skipping the restart leaves the
new routes 404 even after a successful build.

## Application Security (roles — added 2026-07)

PARA declares 4 roles (self-registration in `para.ts` + mirrored in the
app-security manifest): `view`, `edit-types`, `edit-values`, `dpl-import`.
All OPEN until an admin assigns groups in `/app-security`
(docs/wui-app-security/INTEGRATION.md).

- **`view`** (gated since 0.1.5 — declared but unchecked before, so assigning
  it changed nothing): denied → `para.ts` renders only a "not allowed" message,
  no tab/tree/assistant is mounted (no reads); server-side it gates
  `dpl/export` only (the one PARA-only read route — `GET /dptype/:name` is the
  shared probe of every DP-JSON store, see below). The menu entry stays
  visible: menu gating by role is not supported (wui-app-security NOTES).
- **UI gating** (`hasRole$`, subscribed per component): `edit-types` hides the
  model-tab mutations (new type, add element/substruct, node delete, save,
  delete type — para-type-editor); `edit-values` hides the value/config write
  buttons (para-detail / para-config-detail) and the DP create/rename/delete
  node actions (para-nav); `dpl-import` hides the DPL import button (para.ts —
  export stays open, it only reads).
- **Server-side** (`requireRole` in paraRoute, guard shipped via
  `appSecurityGuard.ts` in the para `wuiPage.backend.shared`): `dptype/change` +
  `DELETE /dptype/:name` → `edit-types`; `dp/rename` → `edit-values`;
  `dpl/import` → `dpl-import`; `dpl/export` → `view`. The page sends its
  WebUI token on those calls (`withAuth()` of wui-kit, since 0.1.5: rename and
  delete in para-dp-dialog, change/delete in para-type-editor, para-dpl): the
  guard knows who calls without the webserver's HTTP authentication. Other
  modules calling `dptype/change` send it too (fleet-core, ai-kit, city-drive).
- ⚠️ **Deliberately NOT gated at the API level**: `dptype/create`, `dp/create`,
  `dp/set`, `DELETE /dp/:name` — they are the SHARED persistence API used by
  every DP-JSON page store (mosaic, ampère, app-security…); gating them with
  PARA roles would 403 an operator saving another page's data. They are gated
  in the PARA UI only.
- **Application Security data is refused** (403, whatever the role,
  `protectAppSecurity` in paraRoute — since 0.1.5): setting an
  `AppSecurity_*.assignments` element (any form: batch, system prefix, config
  attribute), renaming an `AppSecurity_*` datapoint or renaming into one,
  deleting one, changing or deleting the `AppSecurity_Module` type. The role
  assignments hold every module's rights: their only writer is
  `POST /api/app-security/assignments` (role `app-security/manage`). Creating
  those datapoints and writing `.module` / `.roles` (a module's
  self-registration) stay open. The PARA page shows the 403 like any failed
  write. Not covered: a DPL import (`dpl-import`) that carries these
  datapoints — the ASCII manager imports whatever the file holds.
- `edit-values` also gates the **Archive** and **Alarm** tabs' writes (archive
  group select + enable toggle in para-archive; Apply/Disable in para-alarm) —
  they write `_archive` / `_alert_hdl` configs through the same dp/set API.

## `wui dev` mock — `mock/api.mjs`

The package ships a mock of its backend, merged by wui-toolkit into any site that selects or requires
the module (`wui dev`, screenshots). It needs wui-toolkit ≥ 0.20 (route `:params`, the handler's
`fixtures`); an older toolkit leaves the `:name` routes unmatched, as before.

- A datapoint type **exists only when the site's fixtures declare it** (`"types": { "<T>": { "structure": … } }`):
  `GET dptype/<T>` answers its structure (the mock's element types mapped to PARA's names, `Struct` for
  objects), and `POST dptype/create` answers 400 ("already exists") — what `DpJsonStore` /
  `DpSingleJsonStore` / `ensureAppSecurityType` accept as "type ready", so they read the fixtures'
  datapoints.
- Any other type answers 404, and creating it 503: the stores fall back to their in-memory mode with the
  page's own demo data. A mock answering "created" would switch them online onto empty datapoints.
- `dptype/change` and `DELETE dptype/<T>` answer 503; `dp/create`, `dp/set`, `dp/rename`, `DELETE dp/<name>`
  answer `ok` and change nothing (the datapoints live in the browser's mock). `dpl/health` reports no
  dplAscii manager.
