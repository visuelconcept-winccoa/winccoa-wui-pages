<!-- SPDX-FileCopyrightText: 2026 VISUEL CONCEPT -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Changelog — @visuelconcept-winccoa/wui-machine-fleet-3d

## 0.12.0 — unreleased

The atelier is laid out on a grid, its symbols have standard sizes, and zones replace the placement markers. An atelier saved
before opens as it was: nothing moves or changes size until it is asked for.

- **Layout tool** (edit mode): the plan from above with a grid on the floor (0.5, 1, 2 or 5 m, saved in the atelier). A symbol is
  dragged and its **edges** snap to the grid and to the lines of columns; Alt places it freely. Two symbols that overlap turn
  red — a warning, never a refusal.
- **« To place » tray**: new symbols wait there and are dragged onto the floor, or put in the nearest free space.
- **Several symbols at once**: Ctrl or Shift + click, Shift + drag over an area; align, spread, turn a quarter, duplicate, delete.
  Keys: arrows (one step, Alt 0.1 m), R, Ctrl+D, Delete, Escape.
- **Undo and redo** (Ctrl+Z, Ctrl+Y): the changes of the edit session.
- **Standard sizes** (`MachineDef.footprint`): a new symbol takes the size of its model rounded to whole metres, the model fitted
  without being stretched; or a size of one's own. It replaces the free scale factor, still read for the symbols that have one.
  « Standard sizes » and « Align to the grid » tidy an existing atelier on demand.
- **Zones** (`Atelier.zones`): named, coloured rectangles drawn on the floor. A machine belongs to the zone it stands in; moving a zone
  takes its machines along, resizing it does not. The position of a machine is told from the corner of its zone.
- **Zones while viewing**: each shows its name and how many machines are in fault, stopped, producing or offline; a click frames it; the
  zone is a filter; a display toggle hides them all.
- **Model box**: what of a 3D model is clicked and laid out on the floor — a furnace's door that opens, a pipe or a ladder left
  out. A box mesh `mf-footprint` in the GLB sets it (not drawn); the atelier may set its own per model (Symbol tab, « Model box »);
  else the whole model, as before. The selected symbol's box is drawn in edit mode. The click and the hover test these boxes
  instead of every triangle of every model: a gap in a model no longer lets the click through, and a large atelier answers the
  pointer faster.
- **Replace a resource's file** (graphics catalogue): a GLB or an icon takes a new file and keeps its reference — its symbols, and the
  boxes and animations set for it, stay; the open view shows the new file at once.
- **Zone size typed over another zone**: drawn red as typed and kept in the fields, not refused; saved once it fits.
- **Animations following a value** (position mode): an animation of a GLB model follows a datapoint instead of a state — a
  door open as far as its value says, a carriage where it is on its rail, a tilt. The range (value at the first frame, at the
  last) is set once for the model, the datapoint per symbol (Symbol tab, « Animations following a value »), with a slider to see
  it at any point. A new value is reached smoothly; the view draws only while it moves. While it has a value, it alone
  moves its parts: the run animation may move them too (an arc that blinks follows the current where it is known).
- **Floor marking** (Display tab, `DisplayConfig.floorMarks`): under each machine out of its normal state — or in a fault, or none —
  a band around it like a factory's safety tape — stripes of its state's colour and black, rounded corners — a glow, and a
  curtain of light rising from the band and fading upwards, seen from afar and over the machine (« Curtain of light », on by
  default). A new one pulses a few seconds, its stripes running, then stays still; a fault's breathes as long as it lasts. Readable on a light floor as on a dark one, seen from
  afar and through the roof's gaps, without hiding the model. Not shown in edit mode, nor for a machine not connected.
- **Placement markers are gone**, and the conversion of an old atelier's markers into zones with them: what an atelier saved of
  them is ignored, its machines do not move. The symbol's « Marker (e.g. C7) » field is now « Location (e.g. C7) »: it always was a
  free location code.
- **States shown with each machine's own mapping**: the LED of a GLB model and its run animation, the floor mark, the name tag
  and the symbol list take the colours and states of the machine's state mapping — no longer those of whichever mapping of the
  atelier named the state first.
- **State mappings dialog opens on the machine's mapping**: from a symbol (« Manage state mappings ») on its own mapping, from the
  Display tab on the selected symbol's or else the one driving the most machines — no longer always the first, which may drive
  none. Each mapping in its selector tells how many machines it drives (« MES — 53 machines », « Standard — no machine »).
- **Normal state of a state mapping** (state mappings dialog, « Normal state »; absent: every producing state): the floor marks
  machines out of their normal state by default (« Out of their normal state », Display tab), or the faults only, or none.
- **Symbol list grouped by zone**: when the atelier has zones, one section per zone holding a machine, in the zones' order, the
  machines in no zone last. Its header gives the zone's colour, its name, its counts of faults, stops, production and not
  connected, and a button that frames it; it folds, and every zone folds or unfolds at once. The zones folded are each
  viewer's own, kept per atelier. A search shows every section with a match, unfolded. An atelier without zones keeps one list.
- **The bubbles and the status dots are gone**: the machine's model is clicked or tapped, and its panel says the rest. A
  symbol may show its name over it (« Show its name over it », Symbol tab and the symbol's dialog; off by default): a small
  tag edged in its state's colour, which a tap or a click selects too. Nothing to drag, resize or hover: the same with a finger as with a
  mouse. Gone with them: the « Labels » and « Alerts only » buttons, « Show on hover only » (Display tab), the « Bubble » column
  of the Affichage tab (the popup and dashboard columns stay), and each viewer's own bubbles. The places, sizes and lines of the
  bubbles saved in an atelier are left in it and ignored.
- **The « Welcome atelier » button is gone**: the atelier opened first is no longer chosen from the view. The one already chosen
  (the atelier's `landing`, and a viewer's own default page) still opens first.
- Requires wui-fleet-core `^0.3.9`.

## 0.11.4 — unreleased

The atelier has an edit mode, the 3D view looks better at no cost per frame, and an atelier JSON import is saved.

- **Edit mode**: « Edit » reserves the atelier and lays the editing tools over the scene, « Done » gives it back. The
  toolbar only keeps the viewer's tools. A small palette (select and move, markers, add a symbol) faces a panel with tabs —
  symbol, atelier, display, library, file — which moves to either side, resizes and closes, and stays as each user left it.
- **A GLB model's animations are given to the states**: the Symbol tab lists the state mapping's states, each automatic
  (`mf-run` while producing, as before), still, or one of the model's animations, in a loop or once; a button plays it on
  the machine. One setting for every machine with that model and mapping, saved in the atelier. `glbpack.py` now keeps
  several animations, gathered by name (`clip_name="mf-run"` for the former single one).
- **Building, sky and the everyday settings of a symbol are set in the panel, live**: seen at once in the scene and saved as
  they are made. The Building configuration dialog is gone (and its Cancel with it).
- **Symbols are selected in edit mode too**: a click shows the settings, a drag moves; a trembling click no longer moves.
- **The last change is saved when the view is left** at once: made less than half a second before, it was lost.
- **Without the role `edit`**, the read-only buttons to the building, opening view, mappings and catalog are gone; the export stays.

- **Neutral tone mapping** (Khronos PBR Neutral) instead of ACES: the palette's and the states' colours are no longer
  shifted or greyed.
- **Sharper shadows**: 4096² where the GPU takes 8192 (2048² otherwise), and the sun's frustum fitted to the box of
  the building and the machines as the sun sees it, instead of a square around its bounding circle.
- **Selection outline**: the machine of the open detail card is outlined, seen through walls and machines (3 px,
  white at 90 %). Drawn in a mask pass clipped to the machine's box on screen, only while a machine is selected.
- **Sky and fog**: a vertical gradient behind the 3D view, in the colours of the iX theme (light or dark, followed
  live), and a far linear fog of the horizon's colour that starts past the whole building (no machine is ever
  fogged). The terrain only takes the shadows. The plan (2D) has no fog.
- **The sky is chosen per atelier** (edit panel): the theme's colours (default), clear day, overcast,
  sunset, night, or two colours of one's own (top and horizon), with a preview. Saved in the atelier
  (`building.sky`), exported and imported with it. Requires wui-fleet-core `^0.3.8`.
- **Double click on a machine** (its model, dot or bubble; not in edit mode): the camera goes close to it; again, back
  to where it was. From one machine to another, the way back stays the view before the first one.
- **The saved views are managed from their bar**, the way GitHub does a project's: the views for everyone then the user's own at the bottom of the
  scene, "+" saving the current one (for me, for everyone: role `views`) and asking its name, and a menu on the selected view — rename,
  default view, update, delete (confirmed). The selected view is filled, the others outlined. The list of views of the toolbar is gone; its button keeps the welcome atelier.
- **A saved view keeps the filters** (tags and states) **and the display toggles** (roof, labels, alerts only, bubbles
  on hover) and puts them back, for the viewer only: the atelier's own settings do not change. A view saved before leaves them as they are.
- **A more compact navigation pad**: the fixed views are around the arrows, each on the side it looks from, as cube
  icons with the face seen filled; the side view is now two, left and right.
- **A click on the selected machine lets it go**: its outline and its detail card are removed (after 0.3 s: a double
  click keeps it selected).
- **The camera sent to a machine sees its front** (double click, machine panel): it follows the machine's rotation; it
  always came from the same side of the workshop, so a turned machine was seen from behind.
- **Baked ambient occlusion in the models**: GLB vertex colours (`COLOR_0`) are kept and shown; the Blender
  workflow bakes the occlusion into them (docs/wui-machine-fleet-3d/blender/bake_ao.py).
- **Screen-space ambient occlusion** (`SceneController.setAmbientOcclusion`), kept at hand and off by default.
- **An atelier JSON import is saved**: it only replaced the scene, and the next opening came back to the stored
  atelier unless another edit followed.

## 0.11.3 — unreleased

Requires wui-app-security `^0.1.5`.

- **One token check**: `fleetGuard.requestIdentity` is now `identityOf` of the shared `appSecurityGuard.ts`, which
  verifies the WebUI token (then the session) for every module; the guard's own copy of the CTRL check is gone.
  Behaviour unchanged, except that a token the webserver cannot check counts as absent instead of letting the
  request through. With a wui-app-security older than 0.1.5 the guard would no longer see the token: hence the
  requirement.

## 0.11.2 — unreleased

An atelier opens again from the overview on a site with thousands of machines (winccoa-fra-msp-stma: ateliers of
1000 and 3000 machines, 4200 in all): the address changed, the page stayed on the overview, and the browser
reported `[wui-router] navigate failed AbortError: Navigation was aborted`.

- **The overview shows the live states 5 times a second at most**, as the atelier view does (0.11.1): each value
  received copied the states of every machine, drew every card and its minimap again and recomputed what every
  machine follows. With thousands of machines the page no longer answered, and opening an atelier was aborted.
- **What the overview follows is recomputed only when a reference changes** (a machine reassigned, #376), not at
  each value of a state.
- **No error on the server's messages out of shape** (wui-fleet-core 0.3.6): the overview threw on each one —
  thousands of `Cannot read properties of undefined (reading 'entries')` in `onStates`. The atelier view no longer
  takes such a message for a save of its atelier, which read its document again.

## 0.11.1 — unreleased

The 3D view lighter with hundreds of machines (measured on 1000 machines and live values at 100 to 3000 changes a
second: 85 % of the page's time went to drawing):

- **Run animations at 30 frames a second**, not 60, and only for the 100 nearest machines in view; the others hold
  their pose, their state light still shows the state. A view where no machine in sight produces draws nothing.
- **No shadow drawn again for the animations**: the moving parts keep the shadow of where they stood; the shadow
  follows the camera and the scene as before. The shadow pass drawn every second animation frame is gone.
- **Live values drawn 10 times a second at most**: state lights and bubbles follow the datapoints, however fast
  they change, without a frame per value.
- **Bubbles laid out only when needed**: when the camera, the values or the pointer change, not at each animation
  frame.
- **Machines placed once**: their parts' positions are computed when they are placed (or moved, tilted), not at
  every frame; only the parts a run animation moves are.
- **The view no longer re-renders for each value**: the counts, the filter bar, the machine list and the detail card
  follow the live values 5 times a second; each value re-rendered them (and went over every machine), and drew the
  shadow again — a thousand times a second with 1000 machines.
- **One state light for all**: the machines share the light's geometry, and one material per state colour.

## 0.11.0 — unreleased

The 3D view lighter and the building readable, and machine models made in Blender (docs/wui-machine-fleet-3d/BLENDER-MODELS.md):

- **Rendering on demand**: the view draws a frame only when something changes (camera, size, pointer over the
  view, live values, filters, edit…), and at most 60 times a second while a machine plays its run animation; an
  idle view draws nothing (it drew at the screen's rate, 60–144 times a second).
- **Shadows framed and drawn when needed**: the sun's shadow covers the building and its machines, not a fixed
  360 m square, with a 2048² map (sharper); it is drawn again only when the scene or the camera changed, or 30
  times a second while machines move.
- **Building opaque, faded in a gradient**: walls, gables and roof in ribbed cladding; what stands between the
  camera and the point looked at — cladding, columns and trusses alike — fades from full at the bottom to gone at
  the top, the back walls and the structure behind stay whole; the roof fades in front, and as a whole once the
  camera is above the eaves. The building is merged into one mesh per material (a few draw calls whatever its
  size).
- **Roof slopes fixed**: the roof panels were turned flat in their own plane instead of pitched, and the rafters
  formed an inverted V (shed and monoslope roofs).
- **GLB models shared**: a model shown by several machines is loaded and parsed once per view; the machines share
  its geometry and materials.
- **Blender conventions**: in a GLB, the material `mf-accent` takes the machine's colour, an empty `mf-led` gets
  the state light (colour of the state), the animation `mf-run` plays while the machine produces. Guide, example
  script and compressor (`glbpack.py`) in docs/wui-machine-fleet-3d/ — the models are not part of the package.
- **Lighting**: image-based (neutral room) + hemisphere + sun, so PBR models read right; the ambient, rim and fill
  lights are gone.
- **Building kit made in Blender (optional)**: when the web server serves it (`/data/dashboard-wc/machine-fleet-3d/building/`:
  `frame.glb`, `clad-normal.png`, `clad-ao.png`, 9 KB in all), a shed-roof building takes its modelled steel frame —
  posts, lattice trusses, purlins, gutters, in five draw calls whatever the size — and its cladding the ribs' baked
  relief and occlusion. Without these files, the procedural building as before. Not part of the package.
- **Demonstration atelier in Blender models**: each machine of the demo names the model of its family
  (`familyGlbUrl`, wui-fleet-core 0.3.5) — `dp:MachineFleet3D_Glb_demo_<model>`, nine resources of the graphics
  catalogue (two furnaces, robot, positioner, lathe, mill, band saw, broaching machine, penetrant-test line), each
  with its run cycle. The GLBs are in docs/wui-machine-fleet-3d/blender/models/demo/ (`demo_models.py`), never in
  the package; `wui dev` serves them through the site's mock. A project shows them once it has these resources.
- **A missing family model keeps the machine as it is**: when the resource named by `familyGlbUrl` does not exist,
  the machine keeps its procedural model (it became a cabinet); a model of its own (`type` 'glb') that is missing
  still gives a cabinet.

Requires wui-fleet-core `^0.3.5`.

## 0.10.0 — 2026-12-18

Requires wui-fleet-core `^0.3.4`.

WebSocket traffic of the Machine Fleet pages (winccoa-wui-pages#109):

- **Only the lines shown are followed**: the atelier view subscribes to the lines a machine shows (in its bubble or
  its popup, within their limit of 10 items) and to its context lines (filters, fixed values); a line shown nowhere is
  no longer followed. On a large atelier, more than half of the lines were never shown.
- **One subscription per machine**: the references of the atelier (#376) in a group of their own, then each machine's
  datapoints (state inputs, stop causes, work order, operation, alarm code, communication, tilt, server KPIs, lines
  shown) in its own `dpConnect` (wui-fleet-core `GroupedFollow`, `live-plan.ts`), opened once its references are known.
  A change sends that machine's values only (about ten), no longer those of a lot of 100; a reference that names
  another datapoint redoes its machine only; the values already received are given again to the machine redone. The
  overview of the ateliers follows the states the same way.
- **No reading before subscribing**: the datapoints are no longer each read with `dpGet` before the subscription; a
  missing one is found by the subscription (wui-fleet-core `connectChecked`), left out, and its machine shows "not
  connected" as before when none of its state inputs exists.
- **Paused when nobody looks**: the atelier view stops its live data when its tab stays hidden, or the view off
  screen, for 30 s; the overview when its tab stays hidden for 30 s. Looked at again, they subscribe anew, the current
  values first.
- **Others' saves known without reading the document at each save**: the atelier view follows the time the atelier's
  datapoint was written (`.json:_online.._stime`), no longer the document itself (about 200 kB sent to each open view
  at each save); the document is read only when someone else wrote it, for their name and revision (#402).
- **The live values no longer saved**: an atelier is saved, and exported, without the values its view received
  (wui-fleet-core `persistedAtelier`).
- **Arriving on an atelier reads that atelier only**: the page reads every atelier only for the overview (or when an
  atelier becomes the default page, to clear the others' mark), no longer at each opening or reload of an atelier.

## 0.9.0 — 2026-12-17

Requires wui-fleet-core `^0.3.3`.

- **Live datapoints followed in lots of at most 100** (winccoa-wui-pages#107): the atelier view, the overview of the
  ateliers, the machine dashboard and the parameter dialog subscribe through wui-fleet-core `connectLots`. In one
  `dpConnect` per atelier, every change of one binding sent the values of all of them — a frame of several hundred
  kilobytes, repeated at each change on a large atelier, to every open page; now a change sends its lot only, and a
  binding in error takes down its lot of 100 only (the bindings are still checked with `dpGet` first).
- **The page no longer subscribes twice to an atelier's states** (winccoa-wui-pages#107): the page's own subscription
  to the states of the shown atelier (with every line and every table of its machines) is removed; the atelier view's
  is the only one, as the page used none of those values.
- **A line's table followed apart, once for the page** (winccoa-wui-pages#107, winccoa-fra-msp-stma#373): the table a
  line is translated through (the article catalogue for the contract) is no longer in the lots, where it travelled
  whole at each change of a state; one subscription per table, shared by the atelier view and the dashboard
  (`followShared`), kept while a reference changes (#376), sent again only when the table itself changes.
- **A line shown through a segment of its value** (winccoa-wui-pages#107): a line with `segment` (e.g. the contract as
  the 2nd segment of the article id, separator `-`) shows that segment in the bubble, the popup, the dashboard and its
  filters, without any table; the dashboard export leaves it out, as a translated line.

## 0.8.0 — 2026-12-01

Requires wui-fleet-core `^0.3.2`.

- **Touch screens** (winccoa-fra-msp-stma#399): in the atelier view, one finger orbits (pans in 2D) as the left button does, two
  fingers pinch to zoom and move together to pan (`OrbitController`, `pinchStep`, tested), a finger drags a bubble, a
  dot or a pin, and the page neither scrolls nor zooms under them (`touch-action: none`). In "bubbles on hover only",
  where there is no pointer over a machine, a finger held half a second on it shows its bubble until a tap on the
  floor (long press, `SceneController`).
- **Bubbles moved and resized outside edit mode, for oneself** (winccoa-fra-msp-stma#400): outside edit mode, dragging a bubble moves
  it and its corner handle resizes it for the viewer only, kept in their user settings on any workstation (wui-fleet-core
  `savePersonalBubble`); a click without moving still selects the machine. Their own bubble shows instead of the
  atelier's, part by part; its ↺ button takes it back to the atelier's. Edit mode shows and changes the atelier's
  bubbles, common to all, as before. Not in a display-only view.
- **Several people on the same atelier** (winccoa-fra-msp-stma#402): one editor at a time — edit mode and the placement markers
  take the atelier's edit lock from the new route `GET|POST /api/ai/fleet/workshops/:id/lock` (backend/fleetLocks.ts:
  `edit` role to take it, held in the webserver's memory, renewed every 30 s, free again after 90 s without renewal, a
  newer view of the same user takes it over); refused, the view says who edits since when, and their buttons wait.
  Each save carries the atelier's next revision and who saved it: a view that sees a save by another view says so —
  « changed by X, Reload » — and saves nothing over it until reloaded (`data/atelier-lock.ts`, tested). Without the
  route (a webserver not updated), editing stays possible as before.

## 0.7.1 — 2026-11-26

- **Fix: a state record created by `kpiCalc` is archived** (winccoa-fra-msp-stma#396). `kpiCalc` read a new record's
  whole archive config before setting it; WinCC OA refuses to read the attributes of an element never archived
  (error 97 each, grouped as 9399), so every record created since `fleetState` 0.6.0 was left unarchived — its state
  live, but no Gantt, no stops, no Pareto, no TRS (« archivage impossible (9399…) » in the log). It now reads the
  config type alone, always readable, and the other attributes only when a config exists. On restart, the records
  left unarchived are archived in the configured group, their history starting then (checked on a WinCC OA 3.21
  project). The tests' WinCC OA now refuses those reads as WinCC OA does.

## 0.7.0 — 2026-11-25

Requires wui-fleet-core `^0.3.1`. **One manager, `kpiCalc`**: stop `fleetState` and remove its line in the WinCC OA
console (`wui build` leaves it, with `javascript/fleetState/`); `kpiCalc` (`node kpiCalc/index.js`, always) is
appended to `config/progs` by `wui build` when missing, to be registered by hand after a deployment by ZIP.

- **The state recorder and the KPI calculator are one manager, `kpiCalc`, deployed by Machine Fleet**
  (winccoa-fra-msp-stma#373, `managers/kpiCalc`): `states.js` (formerly the `fleetState` manager) records the states and
  sends the stop causes, `kpis.js` (formerly the `kpiCalc` manager of wui-fleet-kpi-analysis, which no longer deploys
  one, 0.4.0) computes TRS / MTBF / MTTR from that history — two processes that could not work apart, now one
  connection and one console line. Logs: `[kpiCalc/états]` and `[kpiCalc/KPI]`.

- **States archived in the group the module settings name** (winccoa-fra-msp-stma#374): `stateArchiveGroup` in
  `MachineFleet3D_Settings` (wui-fleet-core `FleetModuleSettings`), e.g. the group of a site's states history; the
  `kpiCalc` manager takes it when it is usable (active, not an alarm group), otherwise the standard value group as
  before, and says so in its log. It applies to the records not archived yet: a record already archived in a usable
  group stays there (`keepsArchive`), as NGA reads an element in its current group only — moving it hid its whole
  history from the Gantt, the stops and the TRS (checked on a WinCC OA 3.21 project, winccoa-fra-msp-stma#373).
- **The stop-cause catalogue sent to the machines by Machine Fleet** (winccoa-fra-msp-stma#375): a symbol may declare its controller's
  stop-cause slots (`stopCauseTargets`: the datapoint elements of each slot's code, label and class, the longest code
  and label, the value of each class); `kpiCalc` writes the causes of the symbol's catalogue there, in order, the
  slots left over emptied, whenever they differ: not while its communication (`commDp`) is down, never to an
  input-only address (noted once in its log), checked again at each reading (a catalogue saved, every minute) and as
  soon as the communication comes back (`managers/kpiCalc/cause-push.js`, tested).
- **Bindings through a reference** (winccoa-fra-msp-stma#376): a symbol's references (`refDps`: by name, a datapoint element whose
  value names a datapoint) may be used in its bindings, `{wc}.Context.OF`: a mobile machine follows the workcenter
  it is assigned to. The atelier view, the overview, the machine dashboard and `kpiCalc` follow the references and
  subscribe the bindings anew when one changes; a binding whose reference has no value is unbound (its value no
  longer shown). The datapoint field does not show such a binding as broken; a parameter through a reference is not
  exported to a WinCC OA dashboard (its datapoint is named at runtime only).

- **The atelier view remembers each viewer's last view** (winccoa-fra-msp-stma#367): the camera, its 2D / 3D mode and the machine panel are
  found again on coming back to the atelier, in the viewer's WinCC OA user settings (`fleet-ateliers`), on any
  workstation; "Default view" still goes to the default viewpoint or the opening view. Not in display-only mode
  (a host's embedded view).
- **Fix: the mouse wheel zooms with the pointer on a bubble** (winccoa-fra-msp-stma#369), a dot or a pin: the wheel was only listened to on
  the canvas, under the layer of the bubbles.
- **Fix: a symbol without any state value is no longer in production** (winccoa-fra-msp-stma#370): a symbol imported or created is not
  connected until a value arrives, and a symbol none of whose state inputs is readable (none bound, none existing)
  is shown and counted as not connected (atelier view, overview chips and minimap) instead of keeping the state
  stored with it — production for a new one. The recorder already left such symbols out.
- **Resizing a bubble changes its box, not its text** (winccoa-fra-msp-stma#371): the handle sets the bubble's width and height
  (`bubbleSize`), the text keeps its size; a smaller box hides its last lines whole (never squashed nor cut in half),
  a larger one shows them again. A bubble resized before keeps its width with its text at the normal size.
- **The leader line of a moved bubble meets the edge that faces the machine** (winccoa-fra-msp-stma#372, `leader-end.ts`) — the side for a
  bubble set beside it, the top for one below — instead of always the middle of the bottom edge, across the
  bubble.

- **"Bubbles on hover only" works with the machine labels hidden** (winccoa-fra-msp-stma#378, `label-visibility.ts`): labels hidden,
  the machine under the pointer still shows its dot and bubble; leaving hover mode hides it again.
- **Placement markers have their own button, apart from edit mode** (winccoa-fra-msp-stma#379): the markers button shows them —
  a click on the floor away from the machines places one, as many as wanted, a marker is dragged to move it and
  clicked to rename or delete it — or hides them; edit mode moves the machines and their bubbles only. Fix on the
  way: with the labels hidden, a bubble rebuilt (an atelier saved) no longer stays empty in the top-left corner.
- **« Add a symbol › From the site » lists the site's machines** (winccoa-fra-msp-stma#381, #380, `data/site-symbols.ts`): instead of the
  site catalogue (`MachineFleet3D_Catalog`, emptied since winccoa-fra-msp-stma#349), the machines the site serves at the path its module
  settings declare (`siteSymbolsUrl`), a `machine-fleet-symbols` file, listed by workcenter — one machine, or all those
  of a workcenter not yet in the atelier — and added like a workcenter's export, with their state mappings; the
  other ateliers' symbols follow under their own heading. « Update the site machines of this atelier » updates in
  place those already there, like a re-export (`sitePlan`: bindings from the site, position, bubble and atelier
  settings kept) — the re-export of an atelier after the update to 2.2.1. Without a
  declared path, the other ateliers' symbols only, as before.
- **A workcenter's re-export replaces a symbol's data only** (winccoa-fra-msp-stma#373, `symbol-import.ts` `EXPORT_FIELDS`): importing
  a workcenter's (or the site's) export over symbols already in the atelier takes their bindings from it and keeps what
  was set in the atelier — name, representation, colour, free tags, dashboards, minimum stop, bubble, position. Any
  replacement now also keeps the bubble's size.
- **A line translated through a table** (winccoa-fra-msp-stma#373, wui-fleet-core `lookup.ts`): a parameter line may show its value
  looked up in a table held by another datapoint (`Kpi.lookup`) — the site's contract line is the article in production
  translated by the MSP article catalogue. The atelier view, the machine dashboard (context line, cards) and its
  filter (the line's history translated by the table as it is now) follow it; not exported to a WinCC OA dashboard.
- **The machine dashboard says why it has no history** (winccoa-fra-msp-stma#382, `history-gap.ts`): no input of the state mapping bound,
  the state not recorded by `kpiCalc` (stopped, not declared, or the symbol just added), or recorded but not archived,
  instead of a bare "No history data" — in the Gantt and in the Pareto.

## 0.6.1 — 2026-11-20

- **Fix**: the published package ships `managers/` again. 0.6.0 left the `fleetState` manager out of its
  `files`, so a site built from the npm package declared a manager it could not find (`wui test`: manager
  "fleetState" is in no lib's managers/ folder) and never recorded the states.

## 0.6.0 — 2026-11-09 (SDS 2.2)

**Upgrade.** Requires wui-fleet-core and fleet-closures `^0.3.0`. New roles, open to all until
assigned in Application Security: **`views`** ("Gérer les vues publiques", e.g. for sysadmin). The
role **`qualify`** of the 0.5.0 previews is gone (#75): remove it from the groups it was given to. New manager
**`fleetState`** (`node | always`, winccoa-fra-msp-stma#339): start it in the WinCC OA console; it records the state
history from then on — the Gantt, the stops, the Pareto and the TRS start again from that moment (the archive of
the bound state datapoints is no longer read). New role **`declare`** ("Déclarer l'état d'une machine"), open to all
until assigned.

- **Machine Fleet computes and records its states itself** (winccoa-fra-msp-stma#339). A state mapping may name
  inputs besides the state datapoint, each symbol binding a datapoint to them (symbol dialog, "État & production");
  its rules test them (=, ≠, between, outside, all of them, a rule's min / max on the state code as before) and a
  rule "Selon la cause" gives the planned or the other state by the class of the stop cause in progress; the
  symbol lists further stop-cause datapoints by priority. The mapping editor edits the inputs, the conditions,
  the states by cause and the order of the rules (`mapping-edit.ts`). The live views — atelier, overview, machine
  dashboard header — compute the state from the inputs (wui-fleet-core `state-eval.ts`), never waiting for a
  manager; the new manager **`fleetState`** computes it the same way (shared cases, thousands of random cases
  compared) and records the state and the cause at each change in `MachineFleet3D_State_<symbol>`, archived in
  WinCC OA's standard value group `_NGA_G_EVENT` (otherwise the active value group of highest priority, never the
  alarm group, whose values cannot be read back): the history the Gantt, the stop list and the Pareto read. A
  datapoint archived in another group is moved to it, its state written again. A symbol may accept a **state declared by an
  operator** (input `declared`), chosen from the machine dashboard with a reason traced in the audit trail
  (role `declare`). The dashboard widgets read a recorded history (state keys) or a raw state datapoint as before.
- **French title "Machine Fleet"** (menu, page header, Application Security, widget folder), instead of "Parc
  machine": the site uses the module's name in French too (winccoa-fra-msp-stma, 13/11/2026 demo).
- **The Parameters tab of the symbol dialog helps check the bindings**: each row shows its current value
  (read while the tab is open; '—' when its datapoint cannot be read); a row with a fixed value and no
  datapoint (machine, workcenter…) shows "Fixed value" instead of an empty datapoint field.
- **"Add a symbol" reworked** (winccoa-fra-msp-stma#338): three sources. **From the site or an atelier**: one list,
  the site's catalogue and the other ateliers' symbols, each with where it comes from. **Import**, as Node-RED
  imports: choose a JSON file or paste the JSON; one symbol, a list, or a workcenter's `machine-fleet-symbols`
  export (version 1, with its state mappings, added to the atelier when it has none of that id), checked before
  anything is added (`symbol-import.ts`, the reason of a refusal shown); a symbol whose id is already in the
  atelier is replaced or skipped, asked symbol by symbol, a replacement keeping its position; the others keep
  the id of the file and are "à placer". **New symbol**: its name and representation only (no state datapoint
  any more), and a 3D model can be uploaded on the spot ("Upload a GLB…", same 2 MB limit as the catalogue).
- **The machine dashboard's Gantt tooltip stays on screen** (winccoa-fra-msp-stma#336): left of the pointer in
  the right half of the screen, above it in the bottom third (`tip-place.ts`), instead of going off screen.
- **Each machine's stop-cause catalogue** (#74, wui-fleet-core 0.3.0): the bubble, the card and the
  machine dashboard name the causes from the machine's own catalogue (`stopCatalogId`), else the default;
  the embedded view gets the catalogues from `GET /api/ai/fleet/workshops/:id` (`stopCatalogs`, one per
  datapoint of type `MachineFleet3D_StopCauses`).
- **Datapoint fields as in the dashboard's widget settings** (`mf-dp-field`, in place of wui-kit's
  `wui-dp-input`): clear button, and the magnifier opens the platform's data selector (systems,
  datapoint tree, CNS, details) in a modal; a datapoint that does not exist shows a red broken link.
  New platform peers: `@siemens/ix`, `@wincc-oa/wui-data-selector-smart-ui` (in the shell's import map).
- **The overview's cards follow the machines' live state**: the dots of each atelier's minimap and its state
  counts read every machine's state datapoint through its mapping (one subscription for the whole page), as
  the atelier view does, and no longer show the state stored with each machine (always "ok" for a machine of
  the site).
- **One "Paramètres" button in the overview**, for the settings pages a site adds — menu entries
  marked `"fleetSettings": true`, or `{ "roles": ["<module>/<role>"] }` to list a page only for a user
  granted one of these roles (usually hidden from the menu), titled and iconned from their entry: it opens
  the only one directly, or a short menu; no button without any. A site adds its own fleet settings without
  a menu entry of their own. The default opening view of every atelier (module settings of 0.5.0) is no
  longer offered there: the setting saved stays in force, each atelier keeps its own opening view.
- **Back to the overview stays on it**: the welcome atelier opens on arriving at the fleet only, no
  longer again when coming back from an atelier (back arrow or browser back), the stop or KPI analysis,
  the non-worked days or a settings page of the site.
- **No cause given by hand to a stop** (#75): the workcenter gives it; the Gantt, the stop list and the
  Pareto show the cause history the machine's cause datapoint holds.

- **Public views and "welcome atelier for everyone" also need the `views` role**, on top of the
  atelier edit right (the server saves the whole atelier under `edit`); "My views" and "welcome atelier for me" stay with each user. The two
  checkboxes read "Atelier d'accueil : pour moi / pour tous".
- **A symbol's name is unique in its atelier** (case, accents and spaces ignored): the symbol
  window refuses a taken or empty name; a symbol added under a taken name gets " (2)", " (3)"…
- **Symbol scale**: "Échelle (×)" in the symbol window, from 0.1 to 10, on the 3D model whatever
  its kind (`symbolScale`, absent = 1).
- **Resizing a bubble** follows the handle both ways (right or down, whichever moves most) and
  scales the whole bubble, text included, keeping its proportions.
- **Gantt dates without hovering**: under the machine-state Gantt, the start, the end and the
  state changes are written (time, with the day past 24 h), a mark on each change; labels that
  would overlap are skipped.
- **Hidden symbol shown in the machine list**: a crossed eye on its row; in edit, a click shows it
  again.
- **Import / export icons the right way round**: import = arrow down, export = arrow up (atelier,
  symbol window, graphics catalogue).
- **Deleting an atelier asks for a reason** (mandatory), written with the deletion in the audit
  trail (`AuditTrail_Fleet`, `reason`); new `mf-reason-dialog`.
- **"Îlot" filter back** in the filter bar (wui-fleet-core 0.3.0), beside UAP, activity, tags and
  state; "Workcenter" stays out (#66).
- **"Affichage" tab**: at most **10 lines in the bubble and 10 in the popup**, counted per column
  ("Bulle n / 10", "Popup n / 10"); a line not shown yet cannot be ticked once 10 are, until
  another is unticked. Past 10 (defaults, older configurations), the last lines in display order
  are hidden.
- A machine carries **any number of parameters**: the "Paramètres" tab no longer stops at 10, so
  the site's catalogue can propose all of a slot's and the atelier picks what it shows.
- **Machine dashboard, "Paramètres Process"**: a context line on top (the `filterable`
  parameters such as article and contract, the fixed-value ones such as machine or workcenter,
  then the work order and the operation), always shown; under it, a card for each process
  parameter ticked in the new **"Tableau de bord"** column of the "Affichage" tab (**at most 10**,
  "Tableau de bord n / 10", in display order), then the TRS. Optional `inDashboard` on the
  `display` entries; absent, the first 10 process parameters in display order are shown.
- **"Add a symbol" wizard**: a new symbol of type "3D model (GLB)" or "Icon (2D)" gets its model or its
  icon at once, from the same picker as the symbol dialog (`mf-graphic-picker`, with "Manage" to import
  some); the wizard opens on "From the site" only when the site offers a machine, else on "New symbol",
  and an empty site list says why (no machine declared, or all already in the atelier).
- **Representations named**: "Armoire", "Icône (2D)", "Modèle 3D (GLB)"… instead of the stored codes
  (`cabinet`, `billboard`, `glb`…), in the wizard, the symbol dialog, the machine list, the popup and the
  dashboard (`machine-type-labels.ts`).

## 0.5.1 — 2026-11-05

- The opening view (#70) is framed again when the view is resized — the machine list or a
  panel opening beside it, full screen, a window or a dashboard tile resized — as long as the user
  has not moved the camera since it was framed (#72). Any move of theirs (drag, wheel, keys, pad
  buttons, presets, fly to a machine, a viewpoint, the 2D / 3D toggle) stops it; "Default view"
  frames it again. A saved viewpoint keeps its pose.

## 0.5.0 — 2026-11-05

**Upgrade.** New role **`configure`** (module settings, common to every atelier) — open until an
admin assigns groups in `/app-security`. Needs fleet-core 0.2.1 and fleet-closures 0.2.1 (the
server-side rule of the module settings).

- **Opening view of an atelier** (#70): an atelier opened without a default viewpoint is framed on
  its placed symbols ("à placer" and hidden ones excluded; the floor when there is none), in one of
  three modes — **A** plan (2D), **B** tilted plan in perspective (3D), **C** tilted plan without
  perspective (2D locked at the tilt: zoom and pan only). Tilt towards the back 5–60°, margin
  0–40 %, the building's front side (where the camera stands).
- **"Paramètres du module"** in the overview: the default opening view of every atelier (DP
  `MachineFleet3D_Settings`, role `configure`), with the three choices rendered live, a preview
  whose tilt is set by dragging, tried on the site's ateliers and on example layouts.
- **"Vue d'ouverture"** in an atelier's toolbar: its front side, and the module's view or a view
  of its own (`Atelier.opening`, role `edit`).
- Opening order (load and "Default view" button): the user's default viewpoint, the atelier's
  public one, the atelier's opening view, the module's. The 3D toggle opens a plan or C setting
  in perspective; the 2D toggle stays the plan straight down.

## 0.4.0 — 2026-11-04 (SDS 2.2)

**Upgrade.** Requires **fleet-closures** (`/api/fleet`, the Fleet's writes checked on the
server by role; deployed headless when not selected) — restart the webserver after
`wui build`. The bubble, filter and display choices a browser kept move to the user's WinCC OA
user settings on first load (`_usr_<id>_WUI_MF_*`, through `/api/ai/fleet/settings`).

### Atelier view
- Bubbles **above their machine**, one third larger, placed and resized by hand per machine,
  or shown **on hover only** per atelier (#55, #56, #59); they stay beside their machines when
  zoomed in and show on large buildings seen whole.
- The **"My bubbles" menu goes**: a bubble shows the atelier's configuration for everyone (#64).
- **Faults, stops and producing machines** counted beside the atelier's name (#65).
- The **2D view stays a plan**: wheel, drag, pad arrows and keys zoom and pan, never back to
  3D (#57).
- **Viewpoints**: public ones (role `edit`) and personal ones (user settings), a default page
  per user and one for everyone; a viewpoint keeps its 2D / 3D mode (#60).
- Filters on machine tags and on machine state; the user's filters, display toggles and
  selections follow them in their user settings.
- **No work-centre notion**: no "Îlot" / "Workcenter" filters, no group outlines (#66).

### Editing
- What an atelier places is a **symbol**; one **"Ajouter un symbole"** wizard — from the site's
  catalogue, from another atelier, from a JSON file, or a short form — replaces "Add a
  machine" and "Add a machine of the site"; a new symbol lands "à placer" (#67).
- **Placement markers** are screen-size location pins created from their own toolbar button,
  chosen in the machine editor; **guides** show only while editing / moving a machine (#58, #63).
- **Building settings**: seven clean floor finishes, perimeter columns and transparent outer
  walls can be hidden, column colour (#61, #62).
- Free tags on a machine; a machine shows its family's model until it has its own; more
  datapoints whose alarms are the machine's; a machine's links kept within the application.

### Machine dashboard
- Stop list, filters (state, stop cause, production context), durations of alarms and Gantt
  periods, alarms filtered by type, the alarm code while the machine does not produce, where
  each parameter value comes from, a parameter's own decimals (`Kpi.decimals`), a button to the
  page the machine belongs to.
- States of the atelier's mapping (five-state supervisions), off-opening states, minimum stop
  per machine; the stop Pareto counts each cause's own time, without cumulative curve.

### Fixes
- Dialogs no longer close when a text selection is released outside their panel (#54).

Earlier versions: see the git history (`libs/wui-machine-fleet-3d`).
