# wui-machine-fleet-3d — business & architecture notes

Standalone **Machine Fleet 3D** WebUI page: a 3D digital twin (Three.js) of a
multi-machine / multi-workshop fleet, with a detail panel per machine, a stop-cause
catalog, a contextualized machine dashboard (gauge cards + Gantt + alarms + Pareto)
and an AI assistant.

Tier: **hub** (central fleet page, default entry point at login). `three`
(`^0.169.0`) is a real npm dependency bundled into the page (no CDN).

## Domain / object

- **Router shell**:
  - `/machine-fleet-3d` (`/fleet-3d`) = **overview** (`mf-atelier-overview`, grid of
    workshop cards + SVG mini-plan).
  - `/machine-fleet-3d/:atelier` = **3D view** of a workshop (`mf-atelier-view`).
  - The route param `:atelier` arrives as the `atelier` **attribute**; navigation via
    `RouterEvent` (`@wincc-oa/wui-models/events/router-event.js`, accepts a string;
    event is `bubbles`+`composed` so it escapes the shadow DOM of the overlays).
- **Embeddable view (added 2026-10, 0.2.0)**: `<wui-fleet-3d-view atelier fill hide-toolbar
  hide-nav>` (`src/fleet-view.ts`, public, guarded define) renders the SAME `mf-atelier-view` with
  `display-only`: camera, live states, labels, selection + detail card, machine list
  (`mf-config-panel list-only`), viewpoints, display toggles (never saved), full screen; no edit
  mode, no management, no machine dialog, no AI prompt, no back / dashboard / links. In that mode
  the view skips the editing loads (graphics library, WinCC OA dashboards, catalog through the
  store) and takes the stop-cause catalog from the element (`stopCauseCatalog`), which reads the
  atelier from `GET /api/ai/fleet/workshops/:id` (role `view`) — no `MachineFleet3D_*` read nor
  `/api/para` type creation from the browser. States: no id / not found (404), forbidden
  (`hasRole$` view, live, or a 403), unavailable (no JSON answer, 5xx; Retry). The element follows
  full screen with its OWN root's `fullscreenElement` (nested shadow roots retarget
  `document.fullscreenElement` to the outermost host). Lifecycle: the view builds its scene in
  `updated` once it has a canvas and releases it on disconnect (`releaseScene`: save timer,
  observers, the per-machine subscriptions (`GroupedFollow.stop`), the tables it follows
  (`SharedFollowSet.stop`),
  `SceneController.dispose` → renderer disposed + `forceContextLoss`); connected again, it rebuilds
  on a fresh canvas (a lost context cannot be reused). The element itself drops the view on
  disconnect and reloads on connect. Guide: [EMBEDDING.md](EMBEDDING.md).
- **Landing page at login**: redirect `/` → `/fleet-3d` (post-login landing forced
  onto the fleet view unless there is an explicit deep-link).
- **Machine model**:
  - **Process families** `MachineProcess` = `generic | usinage | soudage`
    (`MachineDef.process?`). `resolveProcess(m)` = explicit `process`, otherwise derived from
    the `type` (tour/fraiseuse/brocheuse/scie → `usinage`, otherwise `generic`). The family drives
    the simulated and bound domain parameters.
  - **Render types**: "geometric" machines (furnace, robot, tour, basculeur,
    `portique-table` = gantry + rotary table with `tableDiameter`…), **GLB** objects
    (`type:'glb'`, ref `glbUrl`) and **billboards** (`type:'billboard'`, ref `billboardUrl`,
    screen-aligned textured plane).
- **States**: per-machine state mapping (`StateMapping`) with configurable colors
  (`StateMapping.colors`, `StateColorKey` = state | `disconnected`). Defaults:
  warn=red `#ef4444`, stop=yellow `#f59e0b`, maint=blue, disconnected=purple.
- **Mappings with several inputs** (winccoa-fra-msp-stma#339): besides the state datapoint (input `state`), a
  mapping names inputs (`StateMapping.inputs`) that each symbol binds (`MachineDef.inputDps`); a rule matches
  when its `min` / `max` hold on the state code (rounded) and every condition of `when` holds (`=`, `≠`,
  between, outside); a rule `@cause` gives `causeStates.planned` or `.unplanned` by the class of the stop
  cause in progress, the first non-empty of `stopCauseDp` then `stopCauseDps`. A symbol with `declaredState`
  also has the input `declared`: the state an operator declares from the machine dashboard (role `declare`,
  reason traced). One computation, `wui-fleet-core/state-eval.ts`, for the live views; the `kpiCalc`
  manager (formerly `fleetState`) plays the same cases (`state-eval.cases.json`) and records the history.
- **State history**: `MachineFleet3D_State_<symbol>` (`state` = a state key of the mapping, `cause`,
  `declared`, archived in `_NGA_G_EVENT`, WinCC OA's standard value group, when it is active; otherwise in the
  active value group of highest priority; never in the alarm group `_NGA_G_ALERT`, whose values `dpGetPeriod`
  does not return), written by `kpiCalc` (formerly `fleetState`) at each change; a record already archived keeps
  its group (NGA reads an element in its current group only). The Gantt, the stop
  list, the Pareto, the stop and KPI analyses and `kpiCalc` read it; the live views compute the state from the
  inputs and never wait for it.

## Data model (DPs)

DP and type provisioning/CRUD via the backend's **PARA REST API** (see Backend), because
`OaRxJsApi` can **only read/write values** (it cannot create DP/type). `FleetStore`
(`data/fleet-store.ts`) centralizes everything, with an **in-memory (offline) mode** seeded by
`DEMO_ATELIER` if the backend/rights are missing (warning banner).

| DP type | Shape | Content |
|---|---|---|
| `MachineFleet3D_Config` | Struct (`name` String, `json` String) | 1 workshop per DP; `json` = the serialized `Atelier` (machines, mappings, KPIs, display…). |
| `MachineFleet3D_StopCauses` | 1 JSON DP | Stop-cause catalog (serialized array). |
| `MachineFleet3D_Glb` | Struct (`name` String, `data` String base64) | 1 imported GLB 3D object. Ref `dp:<dpName>`. |
| `MachineFleet3D_Billboard` | Struct (`name` String, `data` String base64) | 1 imported billboard image. Ref `dp:<dpName>`. |
| `MachineFleet3D_Closures` | 1 JSON DP | Non-working days / closures (consumed by kpiCalc). |
| `MachineFleet3D_Kpi` | See kpiCalc | One DP per computed KPI (1 per machine×KPI). |
| `MachineFleet3D_State` | Struct String (`state`, `cause`, `machineName`, `atelier`, `updatedAt`, `declared`) | One DP per symbol, created by `fleetState`: the recorded state and cause (archived) and the declared state. |
| `MachineSim` (1 per machine) | See [wui-machine-sim](../wui-machine-sim/NOTES.md) | Simulation DPs (state + cause + parameters) — only with the optional `machine-sim` module. |
| `AI_Assistant_Config` | Struct String (`provider`, `model`, `token`, `mcpServers` JSON, `webSearch` `'true'`/`'false'`, `effort` `low…max`, `maxTokens`, `maxToolRounds`) | AI assistant config (token stored here, never shipped). The last four are opt-out: an empty element means web search ON, effort `medium`, budget 32768, 12 tool rounds. |

- **Workshop persistence**: **debounced** save (`wui:save`) from the 3D view. DP value
  writes via **REST `/api/para/dp/set`** (the WebSocket `dpSet` of `OaRxJsApi` is
  read-only).
- **Graphic resources**: generic API `listResources(kind)`,
  `importResource(kind,name,dataUrl)`, `deleteResource(kind,ref)`, `readResourceDataUrl(ref)`
  (`kind` = `glb | billboard`, identical model). The scene-controller has a single resolver
  (`setResourceResolver`); GLB → `GLTFLoader.parse(ArrayBuffer)` (never `.load()` on a
  `data:`), billboard → `applyBillboardTexture` (SVG **and** raster). **Fallback**: if a
  `dp:` no longer resolves, the object is replaced by a 3D cabinet (`swapToFallback`) — for its own model
  (`type` 'glb'); a family model (`familyGlbUrl`) that does not resolve leaves the procedural model (0.11.0).
- **Shared GLB models** (`scene/model-cache.ts`, `scene/model-instance.ts`, 0.11.0): a model is resolved
  and parsed **once per view**, keyed by its reference (`glbUrl` / `familyGlbUrl`); each machine shows a
  clone sharing its geometries, materials and textures (marked `userData.mfShared`, skipped by
  `disposeObject`, freed by the cache when no machine refers to the model any more). Blender conventions:
  material `mf-accent` repainted with `MachineDef.color` (copied per machine), empty `mf-led` gets the
  state light (colour of the state, disconnected included; one cylinder geometry for every machine, one
  material per colour, both shared — 0.11.1), animation `mf-run` (else the first) plays while
  the state is producing. **Animations by state** (0.11.4): `Atelier.modelAnimations[model ref][mapping id][state]` =
  `{ clip, once? }` (`clip: ''` = still) replaces that rule for a state, 'disconnected' included, for every machine of the
  model with that mapping; a clip no longer in the model falls back to the rule (`ModelInstance.setState`). Set in the edit
  panel (`mf-state-animations`), with a try-out that is not saved. **Animations following a value** (position mode,
  0.12.0, `value-animations.ts`): `Atelier.valueAnimations[model ref][clip] = { min, max }` and each machine's
  `MachineDef.clipDps[clip]` (a reference may be used, #376); the live value (`clipValues`, never saved) sets the
  clip's frame — `min` the first, `max` the last, clamped, `min > max` the other way; no value: the clip is let go of,
  the model as built. **While it has a value, its nodes are its own**: the state's clip is played without their
  tracks (`stateClip` filters a copy, `remask` restarts the state's action when that set of nodes changes) — so a
  model's `mf-run` may keep an arc that blinks, which follows the current on the machines that have a datapoint for it
  and blinks as before on the others. `ModelInstance.setDrives`: the clip's action is held paused at `time = progress × duration`,
  a new value reached by an exponential approach (0.2 s) in `advance` — the view draws only while it moves; such a
  clip is out of the states' choices (`stateClip`, the run fallback takes the next clip). Followed in the machine's
  live group (`DpKind 'clip'`, only for the clips that follow a value); the edit panel's slider poses it by hand
  (`tryDrive`, not saved). The tilter's `tiltDp` is the same idea, older and built in (procedural model). How to make such a model: [BLENDER-MODELS.md](BLENDER-MODELS.md). Models are never
  part of the npm package: `dp:` resource or URL served by the web server.
- **Rendering on demand** (`scene-controller.ts` `tick`, 0.11.0): a frame is drawn only when the camera's
  pose / projection / canvas size changed (compared at each animation frame — orbit, glides, 2D), when a
  pointer, wheel or key event reaches the view's host (orbit, tags, pins), when the API is called
  (`invalidate()`: filters, edit, states…), at most `LIVE_FPS` (10) times a second for live values
  (`updateMachineLive`, 0.11.1), or at most `ANIM_FPS` (30, 60 before 0.11.1) times a second while a GLB
  machine in view plays `mf-run`. An idle view draws nothing. A change that a frame would not show
  otherwise must call `invalidate()` (`invalidate(true)` when it moves something that casts a shadow).
- **Frame budget** (`scene/render-budget.ts`, 0.11.1 — measured with 1000 machines, 85 % of the page's
  time went to three.js): a frame that only advances the animations does not lay out the tags, pins,
  billboards and accent lights again (`layoutDirty`, set by `invalidate()`, a camera move, live values);
  only the `ANIM_BUDGET` (100) nearest animated machines inside the view frustum advance, the others hold
  their pose (their state light still follows). **Static matrices**: every machine's nodes have
  `matrixAutoUpdate = false` once placed (`freezeMatrices` in `createMachine`, `placeGlb`,
  `swapToFallback`); whatever moves a node afterwards composes its matrix — `ModelInstance.advance` the
  nodes its clip animates, the edit drag the machine, the tilt its `mf-tilt` group, the billboards their
  card. **A new transform written on a machine's node must call `updateMatrix()`**, or it will not show.
  The scene, the machines' group and the building are frozen as well: a root composed at each frame makes
  three.js recompute every world matrix under it. `setFilteredOut` does nothing when the set is unchanged.
- **Live values in the view** (`ui/mf-atelier-view.ts` `onDpData`, 0.11.1): each value goes to the scene at once
  (`updateMachineLive`); the view itself (counts, filter bar, machine list, detail card) re-renders at most every
  `LIVE_RENDER_MS` (200) — the new `machines` reference used to be assigned for each value received.
- **Shadows** (0.11.0): `shadowMap.autoUpdate = false`; the sun's shadow camera is framed on the building
  and the machines — since 0.11.4 their box's corners as the sun sees them, no longer the bounding circle of a
  square, which spent most texels on nothing for a long building (`fitShadow`) —, map 4096² where the GPU takes
  8192² textures, else 2048² (drawn only when the scene changes: memory, not frame time); the map is drawn again when the
  scene changed and when the building fade changed (camera moved) — no longer for the animations (0.11.1:
  the moving parts keep the shadow of where they stood, the shadow pass every second frame is gone).
  Lighting: image-based (`RoomEnvironment` prefiltered once) + hemisphere + sun, exposure 1.0; the former
  ambient, rim and fill lights are gone.
  Tone mapping Khronos PBR Neutral since 0.11.4 (ACES before: it shifted and greyed the palette and the states).
- **Ambient occlusion** (`scene/ambient-occlusion.ts`, 0.11.4, 3D view only): the scene is drawn once into a
  multisampled half-float target with a depth texture; three's `GTAOPass` rebuilds the normals from that depth
  (`setGBuffer(depth)`: no second pass over the machines), works at half resolution, denoised, then `OutputPass`
  tone-maps to the canvas. **Off** (tried, not kept): `setAmbientOcclusion(true)` turns it on;
  off, the frame goes straight to the canvas, as in the 2D view. A GPU without half-float targets never gets it.
- **Selection outline** (`scene/selection-outline.ts`, 0.11.4): the machine of the open detail card
  (`setSelected`) is outlined over the frame, seen through walls and machines: its meshes, put on
  `OUTLINE_LAYER` (the lights too — a pass without them would change three.js' lights state and every lit
  material would check its program again), drawn white into a mask, then a quad paints a 3 CSS px band around
  it, white at 90 % (the theme colour was too loud; 2 px at 75 % was too faint). Both passes are clipped to the machine's box on screen and run only while a
  machine is selected; the canvas keeps its MSAA (no post-processing chain).
- **Sky and fog** (`scene/sky.ts`, 0.11.4): a vertical gradient across the canvas (`scene.background`, a 2×256
  texture, no cost per frame), soft blue-grey at the top, lighter and a touch warm low down. Not a dome:
  the view looks down on the building (38° by default, its top edge 15° below the horizon) and never
  reaches the horizon — a dome seen from above was a bowl of rings. The terrain is a `ShadowMaterial`
  (the shadows only): a lit grey ground never matched the theme's sky (a halo around the building).
  Colours mix the iX tokens (`--theme-color-1/-2/-info/-warning/-std-text`), resolved by
  `mf-atelier-view` on a probe element and read again when the shell switches the theme
  (MutationObserver on `<html>`/`<body>`). The linear fog has the horizon's colour and starts past
  the whole building (orbit distance + its diagonal): no machine is ever fogged. The plan
  (orthographic) has no fog (pushed out of reach, not removed: that would recompile every material).
  An atelier may have its own sky (`building.sky`, edit panel, Atelier tab): a preset of `SKY_PRESETS` or two
  `#rrggbb` colours, the fog taking the horizon's; it then no longer follows the theme (`chosenSky`, null = the theme).
  Reflections stay the RoomEnvironment of `scene.environment`; the hemisphere light is unchanged.
- **Edit mode and its panel** (0.11.4): outside it the atelier view only has the viewer's tools (display toggles, saved
  views, list) and the « Edit » button (role `edit`; disabled while someone else holds the lock). `startEditing` takes the edit
  lock and lays over the scene the tools (select and move, layout, zones, add a symbol, undo, redo) and `mf-edit-panel`;
  `stopEditing` makes the save still waiting, then gives the lock back. A frame around the
  scene and a badge say so. The scene keeps its size and nothing of its overlay moves: the panel keeps clear of the saved
  views and of the navigation pad. The detail card is not shown meanwhile. Dialogs are
  writable in edit mode only.
  - `mf-edit-panel` holds no data: it is given the atelier and tells the changed properties. Tabs: symbol, layout, zones, atelier (name, building,
    sky, opening view), display, library, file (import, export, delete). The dense editors stay dialogs, opened from it.
  - Changes are live: `showInScene` rebuilds at most every 80 ms, a symbol alone (`SceneController.replaceMachine`), the save
    waits 500 ms. There is no Cancel.
  - Its tab, side, width and open state are the user's (`loadEditPanel` / `saveEditPanel` of wui-fleet-core, key `editPanel` of
    the `fleet-views` setting).
  - In edit mode a click that does not move (5 px) selects the machine and shows its tab.
- **Click on the selected machine** (`click-select.ts`, 0.11.4): lets it go after 300 ms, unless a second click makes it
  a double click.
- **Double click** (`scene/close-up.ts`, 0.11.4): on a machine (model, dot, tag) outside edit mode, the camera
  frames it as the panel's focus does, before its front (+Z of the model, turned by `rotationY`: `frontDirection`); again, back to the pose before. A camera moved away since (more than twice the
  close-up's distance) or a 2D / 3D switch forgets the way back.
- **Building** (`scene/building-builder.ts`, `scene/building-fade.ts`, 0.11.0): opaque ribbed cladding
  (walls, gables, roof); a shader rule fades, in a gradient, what stands between the camera and the orbit
  target — in front of the vertical plane through the target — and the walls seen face-on: full at the
  bottom (0.9 m, from the floor when the camera comes down), gone 2.9 m higher; columns and trusses follow
  the same rule (ordered dither, opaque, with a depth material so the faded parts cast no shadow), the
  cladding blends. The roof fades in front of the target and as a whole once the camera is above the eaves.
  The whole building is merged into one mesh per material (`scene/merge-by-material.ts`). Roof slopes fixed:
  a panel is turned about X only (−π/2 ± pitch) — the former `YXZ` order with a Z rotation spun it flat —
  and the rafters no longer form an inverted V (shed and monoslope).
- **Blender building kit** (`scene/building-kit.ts`, `scene/building-frame.ts`, 0.11.0, optional): when the web
  server serves `frame.glb`, `clad-normal.png` and `clad-ao.png` under `BUILDING_KIT_BASE`
  (`/data/dashboard-wc/machine-fleet-3d/building`), a **shed-roof** building takes the kit's steel frame — posts,
  plates, lattice trusses, purlins, gutters as five `InstancedMesh`es, stretched to the building (posts to the
  eaves, trusses along the rafters) — instead of the procedural columns and trusses, and its cladding takes the
  baked relief and occlusion (1 m tile) instead of the canvas texture. The posts and plates go with the building,
  the rest with the roof (hidden and faded with it). The kit is loaded once per view (`setBuildingKit`), its
  geometries and textures shared (`userData.mfShared`); missing files leave the procedural building. The fade
  takes `instanceMatrix` into the world position (`USE_INSTANCING`), so instances fade where they stand. Mesh
  names arrive without Blender's dot (`mf-post.001` → `mf-post001`): `partName` drops the suffix. Files and how to
  make them: [BLENDER-MODELS.md § 7](BLENDER-MODELS.md#7-building-kit-optional).
- **Unified display**: single source of truth `MachineDef.display?: DisplayEntry[]`
  (`{ref, inPopup, inDashboard?}`, order = index; an `inBubble` saved before 0.12.0 is ignored). `ref` ∈ `state | stopCause | workOrder |
  operation | param:<key> | kpi:<id>`. `resolveDisplaySlots(m)` builds the ordered
  catalog; items missing from `display` are auto-added (new params/KPIs
  appear on their own). The old scattered visibility toggles have been removed.
- **Name tags** (`scene/label-manager.ts`, 0.12.0 — they replaced the bubbles of KPIs, redundant with the detail panel and
  unusable with a finger, and their status dots): only for a symbol with `MachineDef.showName` (off by default; Symbol tab,
  « Afficher son nom au-dessus », and the symbol's dialog; `Machine.suppressLabel` otherwise), a small tag over it, its name
  edged in its state's colour, tooltip "name — state" (or "à placer", dashed). Hidden while the tools of the floor are in use,
  and beyond a distance from the building's size. Each tag sits right above its machine (#55), decluttered every frame — the
  cheapest free spot around its own (up first, then sideways, below last), a leader from the top of the machine only for a
  tag moved away. A tap or a click selects (detail panel), a double click frames the machine; nothing is dragged
  or resized. The fields the bubbles left in stored ateliers (`bubbleOffset`, `bubbleSize`, `bubbleScale`,
  `display.labels`, `alertOnly`, `bubblesOnHover`, `inBubble`, `showInBubble`) are ignored, not removed.
- **Layout tool** (`layout/`, `scene/layout-tool.ts`, `scene/layout-overlay.ts`, 0.12.0): the tools of the floor work on the plan, the
  whole floor framed; leaving them gives the 3D view back. Meanwhile the roof and the tags are hidden.
  - `layout/` is pure and tested without a scene: `geometry.ts` (grid, snapping, overlaps, free places), `footprint.ts` (sizes),
    `arrange.ts`, `zone-edit.ts`, `layout-actions.ts` (what each tool changes), `edit-history.ts`.
  - The grid starts at the building's corner; the lines of columns are extra guides when they fall off its step. What snaps is the
    symbol's nearest **edge**, not its middle: two symbols of different widths line up side by side.
  - A move, a turn or a size only re-poses the model (`SceneController.syncPlacements`); nothing is rebuilt.
- **Size of a symbol** (`MachineDef.footprint`, 0.12.0): `'standard'` (the model's size rounded to whole metres, 1 m at least) or
  `[width, depth]`. The model is scaled as a whole to fit in it and centred on `x`, `z`. Absent: the model as it is, times
  `symbolScale`, its origin on `x`, `z` — how ateliers saved before were drawn, and still are.
- **States by each machine's mapping** (0.12.0, `machineStateLook` of wui-fleet-core): the LED colour of a GLB model and
  whether it plays its run animation, the floor mark, the name tag and the row of the symbol list take the colour, label and
  producing states of the machine's own mapping (`stateMappingId`, else the atelier's first). Before, one map merged from every
  mapping of the atelier (the first mapping winning a key) coloured them all; the statistics (`fleetStats`) still read it.
  The state mappings dialog opens on the mapping in question (`initialId`: the symbol's, from its dialog; from the edit
  panel the selected symbol's, else the most used) and its selector counts the machines of each (`usage`, `mappingItemLabel`):
  an atelier may keep a mapping no machine uses, whose colours are not the ones shown.
- **Symbol list by zone** (`machine-groups.ts`, `ui/mf-config-panel.ts`, 0.12.0): with zones, the list is one section per
  zone holding a machine (`zoneOf`), in the zones' order, then `NO_ZONE` (no zone, to place included); each group keeps the
  list's order (disconnected, then by severity) and its `fleetStats` in its header. Folded groups: the viewer's own, per atelier
  (`AtelierViewPrefs.folded`, `wui:fold`); a search ignores them. The header's button frames the zone (`wui:zone` → `openZone`).
- **Floor marking** (`layout/floor-marks.ts`, `scene/alert-marks.ts`, `DisplayConfig.floorMarks`, 0.12.0): the machines out
  of their mapping's normal state (`abnormal`, default: `StateMapping.normalState`, none set — out of production,
  `isNormalState`), or in a fault (`faults`), or none (`off`), get a mark on the floor in the colour their own mapping gives
  their state (`machineStateLook`) — a band 0.15 m off the symbol's rectangle, 0.42 m wide, rounded, striped at 45°
  in the state's colour and black like a safety tape (stripes blended by `fwidth` where finer than a pixel), a 0.7 m glow, and a
  curtain of light 2 m high rising from the band's middle line, fading upwards (`DisplayConfig.floorCurtain`, absent = shown): a
  second `InstancedMesh`, a strip around a rounded rectangle placed by the shader from each mark's half-size. Per atelier, Display tab;
  not a viewer's own toggle. None in edit mode (the floor shows the layout), nor for a machine hidden, filtered out, to place or
  not connected.
  - One `InstancedMesh` with a small shader: one draw call whatever the number; the models are not touched (no material
    cloned, no emissive blinking that would fight the PBR light and the state colours of the tags).
  - A new mark (or one for another state) pulses `PULSE_SECONDS` (12 s), then stays still; the mark of a machine in a fault
    (`isFaultState`) breathes as long as it lasts (`BREATH_PERIOD` 2 s, its phase counted on the CPU, `breath`). The tick
    draws on, at `ANIM_FPS`, only while one pulses or a fault is marked; else the view draws on demand again. In the first 3 s after the machines are set the marks are not new — the first
    live values would make them all pulse at opening.
  - The shader's clock counts from the last update of the marks (float32 precision in a view left open for weeks).
- **Model box** (`layout/model-box.ts`, `Atelier.modelBoxes`, 0.12.0): what of a model is clicked and laid out — a door that
  opens, a pipe or a ladder left out. The atelier's box for the GLB (by model reference, edit panel, Symbol tab: one for every
  symbol of the model), else the GLB's `mf-footprint` object (read at load, then taken out of what is drawn), else the whole
  model. It is the `NativeSize` of footprint.ts: the standard size, the scale of a symbol with a footprint and its rectangle
  come from it — a model given a smaller box makes its standard-size symbols larger. A symbol without a footprint keeps its
  position (its model's origin), its rectangle follows the box.
  - The click (`machineAt`) and the hover (`machineNear`) test the boxes, not the triangles: one ray–box test per machine
    (the ray brought into the machine's frame, so the box turns and scales with it), the nearest wins; a billboard's box is
    square, its card turning to face the camera. Nothing of the models is walked through at a click or a move of the pointer.
  - In edit mode the selected symbol's box is drawn in lines (`boxLines`, the theme's primary colour, seen through).
  - Only a GLB shown has one to set: a procedural symbol, a billboard or a model not loaded yet keeps its whole box.
- **Undo** (`layout/edit-history.ts`): one text of the atelier per step, 100 at most, for the time of the edit session. Live values, the
  revision and the landing page are not in it. An undone step is saved like any change.
- **Zones** (`Atelier.zones`, wui-fleet-core `zones.ts`, 0.12.0; SDS 2.2 SL-IMP-02): rectangles along the axes that never
  overlap. A machine keeps no link to its zone: `zoneOf` finds the one its centre stands in, so there is nothing to keep in step.
  They only organise the view — the site's organisation (rights, workcenters) is elsewhere. In the filters the zone is the
  dimension `@zone` (`ZONE_DIMENSION`).
  - Dragged over another zone, a zone is drawn red and left where it was when let go. Typed in the panel (corner, size), a
    value over another zone is not refused either: the zone is drawn red as typed, its fields show it marked invalid, and
    nothing is saved until a value fits (`zoneDraft` of `mf-atelier-view`, `LayoutState.zoneDraft`). It is forgotten as soon
    as the zones change otherwise, another zone is selected or the tool changes; a name or a colour is saved meanwhile.
- **Placement markers** (`Atelier.markers`, `MachineDef.markerId`, before 0.12.0) are gone: zones replace them. What an
  atelier saved of them is left in its document and ignored; the machines' positions are absolute, nothing moves. The
  « Emplacement » of a symbol (`MachineDef.loc`, e.g. C7) is a free location code, not a marker.
- **Viewpoints and default page** (#60): *public* viewpoints and default viewpoint stay in the
  atelier (`viewpoints`, `defaultViewpointId`), written by the role `edit`; every user also has
  *their own* (`wui-fleet-core` `user-views.ts`, user setting `fleet-views` → `WUI_MF_VIEWS`),
  whose default wins for them. A viewpoint keeps its 2D / 3D mode and, since 0.11.4, the filters
  (`filter`, `states`) and the display toggles (`display`; absent in older ones: the current ones stay),
  put back for the viewer only (`userDisplay`), never in the atelier. They are in the bar of
  `mf-view-tabs`: "+" saves, the selected view's menu renames, sets the default, updates, deletes;
  the public ones are written with the role `views`. Default page: the user's own
  ("Ma page par défaut", their settings) else the public one (`Atelier.landing`, one atelier at
  most), opened on arriving at `/fleet-3d` (not when coming back from an atelier). Since 0.12.0 neither is set
  from the view any more (the « Welcome atelier » button is gone): the ones already set still apply.
  No separate "public views" role: the atelier DP is written through `/api/fleet`, which checks
  `edit` for the whole DP — a narrower role would need a store of its own.
- **Opening view** (#70): an atelier opened without a default viewpoint (neither the user's nor
  the public one) is framed on its **placed** symbols — hidden and "à placer" ones excluded, the
  floor when none is placed — in one of three modes: **A** plan (2D, straight down), **B** tilted
  plan in perspective (3D, free orbit), **C** tilted plan without perspective (the 2D orthographic
  camera locked at the tilt: zoom and pan only, as the plan, #57). The camera stands on the
  building's **front** side (entrance south / east / north / west), tilted towards the back by
  5–60°; a margin of 0–40 % around the symbols. Settings at two levels:
  - **module** — "Paramètres du module" in the overview (`mf-module-settings-dialog`), the
    default of every atelier, DP **`MachineFleet3D_Settings`** (type of the same name, element
    `json`: `{ openingView: { mode, tilt, margin } }`), role **`configure`** (checked by
    `/api/fleet`, fleet-closures `fleetRules.ts`), traced in `AuditTrail_Fleet`;
  - **atelier** — "Vue d'ouverture" in the edit panel, Atelier tab (`mf-opening-dialog`):
    `Atelier.opening = { front?, view? }` (no `view` = the module's), role `edit`.

  Both dialogs share `mf-opening-editor`: the three choice cards rendered live, tilt and margin
  sliders, a preview on which the tilt is set by dragging up / down (or the arrow keys), and in the
  module dialog the site's ateliers (blocks of a default footprint) and three example layouts to
  try the setting on (`scene/opening-preview.ts`, one shared WebGL renderer copied into 2D
  canvases). Opening order, for the load and the home button: the user's default viewpoint, the
  public one, the atelier's view, the module's (`resolveOpeningView`). The 3D toggle opens a C or
  A setting in perspective at its tilt; the 2D toggle is the plan straight down. The framing is
  pure (`wui-fleet-core/opening-view.ts` `frameOpeningView`, unit-tested: every corner of the box
  in view, the projected box centred and filling `1 / (1 + margin)`); `SceneController.frameOpening`
  applies it through `OrbitController.frame` / `setPlanLock(on, angle)`.
  **Resize** (#72): while the user has not moved the camera since the opening view was framed,
  a resize of the view frames it again for the new aspect (once per frame, placed at once — a
  glide in progress ends on the new framing). `OrbitController.onUserMove` (drag, wheel, keys,
  steps, presets, focus — never `frame` nor a mode change) clears it (`scene/opening-reframe.ts`);
  a viewpoint is a pose and is never framed again.
- **Symbols** (#67): what an atelier places is called a *symbol* in its configuration (drawer,
  symbol dialog, wizard); the real equipment stays a *machine* (dashboard, states, stops, KPIs).
  Code identifiers (`MachineDef`, `machines`) and stored ateliers are unchanged. One "Ajouter un
  symbole" button opens `mf-symbol-wizard`: from the site's catalogue (keeps the site's id), from
  another atelier (a copy), from a JSON file (as the symbol dialog exports it), or a short form
  (name, representation, state DP); the symbol lands "à placer" at the centre of the floor.
- **No work-centre notion** (#66): no group outlines on the floor (`MachineDef.group` is gone, a
  stored one is ignored), and the tag dimensions "Îlot" / "Workcenter" an integration may still
  write are neither offered by the filter bar nor filtered on (`isFilterDimension`).
- **Each user's own choices** (added 2026-11): the tag and state filters, the display toggles (roof,
  zones — outside edit mode they are the viewer's own, over the atelier's; in edit
  mode they change the atelier's), the machine dashboard filter, and the selections of the stop
  analysis, the KPI analysis and the closures (ateliers, machines, period — a span ending today
  or fixed dates —, sort, tab, year) are kept in the user's **WinCC OA user settings**: one DP
  `_usr_<UserId>_<setting>` of type `_UserDefinedSettings` per user and setting (`WUI_MF_FILTER`,
  `WUI_MF_ATELIERS`, `WUI_MF_DASHBOARD`, `WUI_MF_STOP_ANALYSIS`, `WUI_MF_KPI_ANALYSIS`,
  `WUI_MF_CLOSURES`), the base definition `_uss_<setting>` created on first need, `.Content`,
  `.Format`, `.FullName` and `.SettingName` written as WinCC OA's `usr_addNewSetting` does. Each
  user finds them on any workstation, and again after "Switch user". What the popup shows is
  not a per-user choice: it is the atelier's configuration ("Affichage" tab), the same for
  everyone (the "My bubbles" menu was removed, #64, the viewer's own bubbles in 0.12.0; what they
  stored is ignored and dropped on the next write). Page side:
  `wui-fleet-core` `settings-cache.ts` (synchronous cache, loaded on every login),
  `user-settings.ts` (deferred writes), `fleet-settings-service.ts` (token and user from the
  shell), `page-prefs.ts` (a page's selection). The choices a browser kept before (localStorage
  `wui.machine-fleet.*`) are moved to the user's account on first load, then removed.

## Key algorithms / formulas

### Real-time KPI (kpiCalc manager) — TRS / MTBF / MTTR
Computed **server-side** over a sliding window, DPs archived for trending, value
pushed into the machine popup. `KpiType = 'TRS'|'MTBF'|'MTTR'` (TRS in `%`, MTBF/MTTR in `min`).

- Required = opening − planned stops.
- **TRS** = (required − unplanned) / required × 100.
- **MTBF/MTTR on UNPLANNED time only** (planned stops count as
  operating time and do NOT reduce the metrics):
  - MTBF = (opening − unplanned) / N_failures
  - MTTR = unplanned / N_failures
  - a "failure" = a stop that contains unplanned time.
- **Temporal categorization**: honors **closures** (`MachineFleet3D_Closures`,
  subtracted from each interval) AND the **cause assignment**: the start of a stop with no cause is
  back-filled to the 1st assigned cause then carried forward (`partitionByCause` /
  `causeBoundaries`). As long as no cause is assigned the time counts as **unplanned**;
  once assigned, the whole stop is reclassified as planned/unplanned from its start.
  `classify(code)`: ''/null → unplanned, otherwise `causeClass[code] || __default || unplanned`;
  only `planned` is subtracted from required.

### Stop causes (catalog + fallback)
- `StopCause` = `code` / `description` / `classification` / `isDefault?` ("Default" toggle,
  radio: only one default, `setDefault`). Full JSON persistence → any new field
  persists automatically.
- `formatStopCause(catalog, code)` → `"code — description"` for a known code; for an
  **unknown** code, falls back to the `isDefault` entry (demo catalog: `{code:"NC",
  description:"Non catégorisé / hors catalogue", isDefault:true}`), otherwise the raw code. Used
  by the machine popup and the stop-analysis engine.

### Contextualized machine dashboard (built-in, no echarts)
- Full-screen overlay `mf-machine-dashboard` (100 % of the viewport), four stacked
  bands under the identity header: **period bar** (governs everything below) ·
  **Paramètres Process** as cards · **state Gantt** · **Suivi Alarmes** and the
  **stop-cause Pareto** side by side, one half-width each (SVG/DOM, no echarts).
  Closed by the header button or by <kbd>Escape</kbd> — the panel covers the
  viewport, so there is no backdrop left to click.
- **Nothing is ever clipped** (the constraint that drove the layout): the content
  column scrolls as a whole; the card band scrolls inside past two rows (three
  above 1000 px of height, one below 820 px) and its cap is a whole multiple of the
  fixed row height, so the cut always falls *between* rows; the two bottom panels
  stack below 1100 px; the Pareto's control head wraps rather than overflow.
- **Parameter cards**: one `ix-card` per bound parameter (live `dpConnect` value)
  and per `kpiCalc` KPI (TRS/MTBF/MTTR read off the live machine object, TRS in its
  threshold-band colour), each with a **radial gauge** when the value is numeric —
  a 180° arc with `pathLength="100"`, so the filled portion *is* the percentage and
  no arc-length maths is needed. Non-numeric parameters (programme, outil) show the
  value instead of a gauge.
  - **Gauge scale**: nothing in the fleet model carries an engineering range, so
    it is derived — `%` reads 0–100, anything else is scaled from the values SEEN
    so far (widened, never narrowed, in a non-reactive `Map` so widening during a
    render cannot loop) and rounded outwards to a nice bound. Both bounds are
    printed under the arc so the scale is never implicit. Add `min`/`max` to `Kpi`
    if configured ranges are ever wanted.
  - `ix-card-content` is a flex **row** padded `1rem` with `overflow:hidden`: the
    card CSS overrides the direction and the padding, and the gauge is capped
    (`max-height`) so a card stretched wider than its track cannot overflow the
    fixed row and be clipped.
- **Alarm tracking** = the shared `<wui-alarm-view>` of `@visuelconcept-winccoa/wui-alarms-core`
  in its `panel` layout (same component as the `/alarms` page), bottom-left half of
  the dashboard. Its tabs switch between
  the machine's **standing** alarms and its **archived** ones; the archived ones use
  THIS dashboard's period (hence `hide-period`), and the scope is `scopeFromDpes(...)`
  over the machine's bound datapoints with `strict-scope` so a machine with no bound
  datapoint shows nothing rather than the whole plant. See
  [docs/wui-alarms/INTEGRATION.md](../wui-alarms/INTEGRATION.md).
- **Opening = the data as it stands now** (`init`): the live values are seeded and the
  DP list validated FIRST, then the history is queried ONCE. Never make the first paint
  wait for a state transition — a machine can hold the same state for minutes — and
  issuing the history query after the seed means it goes out on a channel that has just
  answered.
- **Real-time = `dpConnect`** on the machine's **state**, **stop cause** and bound
  parameter DPs. A **change** of the state *or* of the cause reloads (debounced 1.5 s)
  the archived history, so the Gantt AND the Pareto follow a transition and a cause
  assignment (which re-classifies the whole stop, hence the Pareto). Only a real change
  counts (`liveText` vs `lastState`/`lastCause`, both seeded at open): the opening
  `dpConnect` answer repeats the current values and the optional simulator (machineSim) rewrites state+cause
  every 30 s whether they moved or not — neither deserves a pair of archive queries.
  The candidate DPs are `dpGet`-validated before the subscription (that call is also
  the seed): `dpConnect` fails as a **block**, so one stale binding used to take the
  state stream down with it and silently freeze the Gantt. The survivors are followed in
  lots of at most 100 (`connectLots`), a line's table apart and shared with the atelier
  view (`followShared`, winccoa-wui-pages#107).
  On top of the event-driven reload, a **30 s tick** re-queries silently (no spinner)
  while the window ends at "now" — a transition cannot make the *running* segment grow
  nor the ongoing downtime accumulate in the Pareto. The tick stands down on a shifted
  or past-custom window (`isLiveWindow`) and on a hidden tab. Concurrent triggers are
  serialised by a generation token, so a superseded query never overwrites a fresher
  result.
  ⚠️ The Pareto (and each segment's cause) can only follow the cause **if `.cause` is
  NGA-archived** — see the archiving pitfall below.
- Gantt: segments from the state DP's archived history (`resolveState` + `STATE_COLORS`),
  each segment carries its cause (via the cause DP's history + `causeAt` + `formatStopCause`)
  and a bubble on hover. Both the **hover bubble and the CSV export timestamp to the
  second** (`formatDateTimeSec`, `dd/mm/yyyy hh:mm:ss`): a state can flip inside one
  minute, so at minute precision adjacent segments read as starting and ending at the
  same instant and the durations cannot be recomputed in Excel.
- Pareto: `analyseStopCauses` (single-machine) → unplanned → sort by downtime/frequency,
  Top 5/10/All, cumulative/frequency metric, planned/unplanned class, CSV export (`;`+BOM),
  print CSS. "Analyze" button → opens `/fleet-stops` (new tab) with the
  workshop+machine filter in the **URL hash** (`#/fleet-stops?atelier=&machine=`).
- Dashboard choice: `MachineDef.dashboardMode?: 'default'|'oa'` (`resolveDashboardMode`:
  explicit, otherwise `oa` if `dashboardId` is present, otherwise `default`). `mode=oa` →
  `RouterEvent('/dashboard/<id>')`, otherwise the built-in overlay.
- Custom links: `MachineDef.dashboardLinks?` (`{label,icon,url}`, max 3) → extra
  buttons in the popup, opened in a new tab (`noopener,noreferrer`).

### Camera glides and the showcase film (added 2026-10)
- What a button asks of the camera — a preset (top / front / left / right / isometric), "fly to machine"
  (a row of the machine list), a saved viewpoint, the default view, a rotate / tilt / zoom step —
  is eased (`OrbitController.glideTo`: 900 ms for a viewpoint, 320 ms for a step), so the eye
  follows where the camera goes. A drag or the wheel takes over at once, from where the camera
  is. No glide when the system asks for reduced motion (`prefers-reduced-motion`).
- `SceneController.resize` draws at once after `setSize` (which clears the canvas): opening the
  machine list beside the view no longer flashes it black on a slow GPU.
- The demo atelier (`DEMO_ATELIER`, wui-fleet-core) has a light floor (`concrete-white`): its
  machines and their state colours stand out when it is shown or filmed.
  Its machines name Blender models of their family (`familyGlbUrl` = `dp:MachineFleet3D_Glb_demo_<model>`,
  0.11.0): the site mock of `wui dev` has these nine resources (files in `blender/models/demo/`), a project
  shows them once it has them ([BLENDER-MODELS.md](BLENDER-MODELS.md) § 8).
- Showcase film (`wuiPage.showcase`, wui-toolkit ≥ 0.25): the machine list (sorted alert →
  stopped → …, so the first rows are the machines to look at), a zoom on the first two, back to the
  overview. Its camera steps are `"slow": 8`: without a GPU (SwiftShader) this scene draws about
  3 frames a second whatever the size (382 draw calls), so they are recorded 8 times slower and
  played back at their pace — about 15 frames a second of motion.

## Backend / manager

**Tier hub** page: backend module `backend/modules/machine-fleet-3d` + the `aiAssistant`
manager (`wui-ai-kit`, registered `manual` via `wuiPage.backend.progs`). Since 0.3.0 it no longer
deploys `machineSim` (now the optional [`machine-sim`](../wui-machine-sim/README.md) module) nor
`kpiCalc` (owned by [`fleet-kpi-analysis`](../wui-fleet-kpi-analysis/NOTES.md)): selecting the 3D
page — e.g. only to embed `<wui-fleet-3d-view>` on a production site — starts no simulation and
no KPI computation. The page degrades by itself without them: a binding or a KPI datapoint that
does not exist is left out by its subscription (wui-fleet-core `connectChecked`).

- **Own backend `/api/ai`** (`backend/aiRoute.ts`, class `AiRoute`): the AI bridge routes of
  wui-ai-kit (`/health`, `/chat`, its `aiController.ts` copied in at deploy time — keep the wiring
  in step with `libs/wui-ai-kit/backend/aiRoute.ts`) plus, since 0.2.0, the read-only atelier
  routes `GET /fleet/workshops` (`{ id, name, machineCount }[]`) and `GET /fleet/workshops/:id`
  (`{ atelier, stopCauses }`), behind the `view` role (`backend/fleetGuard.ts`, the WebUI token verified as in remote-vnc's `vncGuard.ts`)
  (`backend/fleetAteliers.ts`: `dpNames('MachineFleet3D_*', 'MachineFleet3D_Config')` — the type
  filter keeps out the `_StopCauses`, `_Kpi_*`, `_Glb_*`… DPs of the same prefix —, ids checked
  against `^[A-Za-z0-9_-]{1,128}$`, nothing created when the type is absent). The class and file
  keep the names the toolkit's descriptor `index.ts` imports (written ONCE per target), so an
  existing target mounts the new routes on redeploy without editing it. One mount per module in
  wui-toolkit: hence `/api/ai/fleet` rather than `/api/fleet`.
- **User settings** `GET` / `PUT /api/ai/fleet/settings/:key` (`backend/fleetSettings.ts`, added
  2026-11): the caller's own value, identified by the WebUI token (`fleetGuard.requestIdentity`),
  no role; 401 without a valid token, 404 for a key not in `FLEET_SETTINGS`, 413 above 16,000
  characters. The fleet pages (Machine Fleet, the analyses, the closures) all use it.

- **Backend module `/api/para`** (REST PARA): the only way to **create DP/type** and to **write
  values** (`POST /api/para/dptype/create`, `/api/para/dp/create`, `/api/para/dp/set`,
  `DELETE /api/para/dp/:name?dpType=`). The `/api/para/dp/set` route must accept large
  bodies (base64 GLB/billboard objects): `json({limit:'8mb'})` — the default limit ~100 KB
  would break the import. Reading goes through `OaRxJsApi.dpGet/dpNames` and `dpConnect`.
- **machineSim** — moved to the optional [`machine-sim`](../wui-machine-sim/NOTES.md) module
  (0.3.0): creates and drives `MachineSim_<machine>` DPs; its AUTO_MAP (wiring unbound machines to
  them, saving the atelier) is opt-in (`--auto-map`). The page does not call it and has no
  simulator-specific feature; the machine dialog's process family only chooses which parameter
  set AUTO_MAP binds.
- **kpiCalc** (manager of `fleet-kpi-analysis`, not deployed by this module since 0.3.0): creates the `MachineFleet3D_Kpi` type (`value` Float
  **archived** + Strings `kpiType,machineId,machineName,window,unit,updatedAt`); one DP per KPI
  named `MachineFleet3D_Kpi_<sanitize(machineId)>_<sanitize(kpiId)>` (sanitize:
  `[^A-Za-z0-9_]→_`). Per-KPI NGA archiving driven by `MachineKpi.archive`/`archiveGroup`
  (`disableArchived` / `ensureArchived`). Re-reads config+closures+KPIs every 60 s,
  base tick 15 s. 3D popup subscribed to `…_<kpiId>.value` via `DpTarget` kind `kpiCalc`.
- **aiAssistant** (manager of `wui-ai-kit`, deployed by this module, `manual` since 0.3.0 — the
  assistant is off until `dashboard-features.json` enables it): hosts the **vRPC service `AiAssistant`** (`Chat`
  function). 3-tier architecture: WebUI `mf-ai-prompt` → `POST /api/ai/chat` (webserver,
  same origin) → vRPC stub → `AiAssistant` service → provider via `fetch`. The WebUI runtime
  has no MSA/vRPC client, hence the mandatory HTTP bridge. Raw fetch providers (Anthropic
  `/v1/messages`, OpenAI/Mistral `/v1/chat/completions`, Gemini `:generateContent`);
  **no sampling parameter** sent (opus-4-x returns 400 on temperature/top_p);
  `max_tokens` required by Anthropic (set to 8192). **Local MCP** tool loop: the manager is
  itself the MCP client (`gatherMcpTools` + local execution via `mcp.callTool`), so the
  cloud provider never reaches the MCP server → `localhost` works.
- **MCP server (optional, external — not shipped)**: aiAssistant is the MCP *client*
  and reaches an MCP server (Streamable-HTTP) at the URL/token in the `mcpServers` of
  `AI_Assistant_Config` (default `http://127.0.0.1:3000/mcp`). The server itself is
  ETM's `@etm-professional-control/winccoa-mcp-server` (ISC) — install/run it
  separately for MCP tools; the assistant works without it (no tools).

**Security**: the AI provider tokens are read from `AI_Assistant_Config` — **none
are shipped**.

## Audit trail (GxP) — `AuditTrail_Fleet`

Every user edit across the fleet feature (this page + the KPI and stop-cause
sub-pages + closures) is traced into one shared `_AuditTrail` DP
**`AuditTrail_Fleet`**, via the shared-kit `AuditTrailWriter`
(`@visuelconcept-winccoa/wui-kit/data/audit-trail.ts`). The `item` (Élément) column is the
**impacted DPE**; the `itemtype` distinguishes the entity kind. Two integration points:

- **Atelier CRUD** is traced in the **page shell** (`machine-fleet-3d.ts`
  `onCreate`/`onSave`/`onRemoveActive`, itemType `Atelier`). The UPDATE diff runs on a
  `projectAtelier()` **projection** that strips live machine fields driven by
  `dpConnect` (`state`, `connected`, `stopCause`, `stopCauseLabel`, `workOrder`,
  `operation`, `tiltAngle`, `kpiCalcValues`, `kpiCalcColors`, and `kpis[].value`) and
  excludes camera viewpoints — so live-value churn or a viewpoint bookmark never logs a
  phantom config change. `before` is read from `this.ateliers` **before** the `map()`
  reassignment; the `if (diff)` guard suppresses no-op saves.
- **App-level edits** are traced in the shared **`FleetStore`** (`wui-fleet-core`,
  reached from every fleet page): stop-cause catalog (`StopCauseCatalog`), KPI
  opening-time closures (`Closures`), graphics resources (`GraphicResource`,
  import/delete — the base64 `.data` blob is **never** logged), and NGA value-archive
  config (`ArchiveConfig`). `importResource`/`deleteResource` call a no-audit
  `writeResourceLibrary` so the nested library write doesn't emit a second row.

All writes are best-effort (never throw into the edit), no-op when the store is offline
(in-memory demo), and write all `_AuditTrail` leaves in one `dp/set` (one viewer row).
`fleet-kpi-analysis` is read-only and contributes no writes. WinCC OA dashboards
(DashboardService) and the AI-assistant config are separate subsystems, not traced here.

## Pitfalls / things to know

- **OaRxJsApi (read/binding)**:
  - `dpGet` returns the **raw value** (`unknown | unknown[]`), NOT `{ value: [] }` — do not
    read `.value[0]` blindly, extract recursively.
  - List a type's DPs via `WuiDpeService.listDatapoints(typeName)` (command
    `etm.model.type.listDps`), **not** `dpNames('*', type)` (it does not filter as expected).
  - `dpConnect(dps,true)` emits `{ dp, value }` but the `dp` names are **server-normalized**
    (`System1:` prefix, `:_original.._value` suffix, trailing dot) → map the targets by a
    **normalized** name (`normDp`), otherwise the lookup fails and the state/KPI never updates.
  - A `dpConnect` on a **list** emits **every** value of the list at each change of **one** of
    them, and fails whole on one bad name (winccoa-wui-pages#107): never pass it a whole atelier,
    go through wui-fleet-core `connectLots` (lots of at most 100, a lot in error ends alone). A
    large, slow-moving value (a table: the article catalogue) is never put in a lot, where it
    would travel at each change of a state: `followShared` gives it its own `dpConnect`, one for
    the page. The browser `OaRxJsApi` has `dpQueryConnect` but no `dpQueryConnectSingle` (a
    manager / webserver-route API).
  - The atelier view and the overview follow **one group per machine** (winccoa-wui-pages#109,
    wui-fleet-core `GroupedFollow`, plan in `live-plan.ts`): the references (#376) in a group of
    their own, then each machine's state inputs, stop causes, information and kpiCalc datapoints and
    the lines it shows (popup — `shownSlots` — and context lines) once its references are
    known. A change sends that machine's values only; a reference naming another datapoint redoes
    that machine only; `sync` keeps an unchanged group open, so the view gives the values already
    received (`lastValues`) to the targets it rebuilds. No `dpGet` before: `connectChecked` splits a
    lot refused at subscription until the missing names are left out alone (`onMissing`).
  - Paused when nobody looks: the view after 30 s off screen (IntersectionObserver) or in a hidden
    tab, the overview after 30 s in a hidden tab; seen again, they subscribe anew.
  - **Never render per value received.** The view and the overview keep each value at once and
    re-render at most every `LIVE_RENDER_MS` (200); the overview recomputes what it follows
    (`watchStates`, over every machine of every atelier) only when a reference's value changes.
    Before 0.11.2 the overview copied every state, drew every card and minimap and ran
    `watchStates` per value: on a site with 4200 machines (winccoa-fra-msp-stma, ateliers of
    1000 and 3000 machines) the page stopped answering, and opening an atelier from it was
    aborted (`[wui-router] navigate failed AbortError: Navigation was aborted`).
  - `dpConnect` passes the server message's `data` on as it is: a real WinCC OA also sends some
    that are not `{ dp: [], value: [] }`. `connectLots` / `connectChecked` leave them out
    (`isDpEmission`, wui-fleet-core 0.3.6); a `dpConnect` called directly must check the shape
    before folding `dp` by position.
  - Others' saves (#402): the view follows `MachineFleet3D_<id>.json:_online.._stime` (not the
    document, ~200 kB at each save) and reads the document only for a write that is not its own
    (`ownWrites`: its saves sent in the last 15 s).
  - The saved document holds no live value (wui-fleet-core `persistedAtelier`); arriving on an
    atelier, the page reads that atelier's document only (`FleetStore.getAtelier`).
  - A line shown through a part of its value (`segment: { separator, index }`, e.g. the contract,
    2nd segment of an MSP article id) needs no table; prefer it to `lookup` when the value carries
    what is shown.
  - `resolveState`: provide a fallback to the 1st mapping if the machine has no
    `stateMappingId`.
  - `OaRxJsApi` does not create DP/type → go through the PARA REST API.
- **Writing**: WebSocket `dpSet` = read-only → any value write goes through
  **REST `/api/para/dp/set`**.
- **Permissions**: `data/permissions.ts` (`canEditFleet()`/`canEditFleet$()`) relies on
  `WuiUserService.canPublish` (resolved via tsyringe; `@wincc-oa/wui-iam-data` externalized so
  the runtime singleton is resolved; `canPublish` is **async** → subscribe to the Observable). In
  view-only: edit button → eye, all mutations (rename/delete/move/import/
  save-view/GLB) hidden.
- **Archiving**: the machines' state **and** cause datapoints must be NGA-archived for the Gantt
  and the Pareto (for the simulator's `MachineSim_*` DPs, see
  [wui-machine-sim NOTES](../wui-machine-sim/NOTES.md#pitfalls)). Without `.cause` archiving
  there is no cause history at all: no cause on the Gantt segments, and a Pareto with nothing
  but the fallback bucket.
  `FleetStore.listArchiveGroups()` only returns the **active** `_NGA_Group` groups
  (`.active === true`).
- **Legacy "0–5" causes**: old data from the simulator's Int era (codes 1–5 + ''→0) may remain
  in the history; they fall back to the default cause.
- **Dynamic iX icons in a button**: an `<ix-icon slot="icon" name=${dynamique}>`
  **does not render** (the deployed ix-icons read `name` only once). Use
  the **`icon=${x}`** attribute/property on `ix-button`/`ix-icon-button`. Static slotted
  names (`name="ontology"`) work. Valid icon names:
  `node_modules/@siemens/ix-icons/dist/ix-icons/svg/` (unknown name → "crossed-out rectangle").
  Deployment-safe list of link icons: `DASHBOARD_LINK_ICONS`.
- **iX shell**: components registered globally by the shell → bare tags, do not
  re-import `@siemens/ix`.
- **Backticks inside a `css` template**: a CSS comment that quotes an identifier
  with backticks (`` /* `ix-card` … */ ``) CLOSES the tagged template — the file then
  fails with a bare `Parsing error: ';' expected` far from the real cause. Quote
  identifiers plainly inside these stylesheets.
- **Strict lint (eslint)**: hex literals as `0xRR_GG_BB`; class member order
  (public < protected < private; arrow-function fields count as private → last);
  `CustomEvent` names = string literals `^wui:[a-z]{3,}$` (no hyphen); avoid
  a method named `flat` (collision `no-magic-array-flat-depth`).
  `no-magic-numbers` = warning only (OK for the 3D code).
- **Manager restart**: after editing a manager (aiAssistant here; machineSim / kpiCalc in their modules)
  or the webserver backend, **restart the affected manager** to apply (mode
  `always` → pmon relaunches it; a manual `start-manager` right after a stop often returns
  "START not possible" but pmon brings it back in ~1 s). No KPI is configured by default →
  kpiCalc runs idle until a KPI is added in the machine dialog.
- **Service worker**: the page bundle has a stable name → a forced reload
  (Ctrl+Shift+R / Ctrl+F5) is often needed after redeployment. A pages-only deployment
  may leave the Siemens SW serving a stale snapshot → intermittent module/route resolution
  failures (blank page); the reliable fix = a full build that regenerates the SW.

## Application Security (roles — added 2026-07)

The page declares 4 roles (self-registration in `machine-fleet-3d.ts`, module id
`machine-fleet-3d`, mirrored in the app-security manifest): `view`, `edit`, `configure`, `ai`.
`configure` (#70) changes the module settings common to every atelier (the default opening view),
combined with `canEditFleet()` like `edit`; `/api/fleet` checks it on `MachineFleet3D_Settings`.
All OPEN until an admin assigns groups in `/app-security`
(docs/wui-app-security/INTEGRATION.md).

- **`view`** gates the page body: when denied, the header/context-generator still
  renders but both routes (overview and 3D view) are replaced by a muted
  forbidden notice (`MSG.shell.roleForbidden`).
- **`edit`** is combined at the PAGE level with the existing `canEditFleet()`
  (canPublish) permission — `canEdit && roleEdit` — and passed down as the
  `canEdit` boolean prop of `mf-atelier-overview` and `mf-atelier-view` (which no
  longer subscribe to `canEditFleet$` themselves; the shell owns both
  subscriptions). It hides every atelier mutation: create/import-demo (overview),
  the whole edit mode of an atelier (its button, tools and panel: rename, delete, building, JSON import), viewpoint
  save/rename/delete/default, machine add/edit/delete and the write side of the
  dialogs (`.canEdit` prop chain). The 3D view drops out of a live edit-mode
  session when the grant is revoked (`willUpdate` on `canEdit`).
- **`ai`** gates the AI-assistant affordance: the `<mf-ai-prompt>` trigger in the
  overview head and the 3D-view topbar is unrendered when denied (passed down as
  the `roleAi` prop).

Read-only data (3D scene, cards, machine popups, dashboards, exports) is never
unrendered by `edit`/`ai` — only by `view`: without `edit`, the export is in the toolbar, not in the edit panel.

## Dashboard widgets (added 2026-09)

The Gantt and the stop-cause Pareto of `mf-machine-dashboard` also exist as two
**WinCC OA dashboard widgets** (`machine-fleet-gantt`, `machine-fleet-dt-analysis`,
source `libs/wui-machine-fleet-3d/oa-data/WebUI/widgets-v2/MachineFleet/`), fed by the dashboard's historic
`data-point` contexts instead of `dpGetPeriod`. See
[docs/machine-fleet-widgets/README.md](../machine-fleet-widgets/README.md) and its NOTES.

## JSON import is saved (fixed 2026-12)

Importing an atelier JSON into the 3D view replaced the scene but never called
`scheduleSave()`: the import was only shown, and the next opening came back to the
stored atelier unless another edit followed. `onImportFile` now ends with
`scheduleSave()`, with the same guards as any edit (edit lock, `displayOnly`).
