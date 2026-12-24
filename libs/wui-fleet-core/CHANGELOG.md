<!-- SPDX-FileCopyrightText: 2026 VISUEL CONCEPT -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Changelog — @visuelconcept-winccoa/wui-fleet-core

## 0.3.9 — unreleased

- **`Atelier.zones`** (`Zone`) and `zones.ts`: named rectangles of the floor. A machine belongs to the zone its centre
  stands in (`zoneOf`); `withZone` makes it a filter dimension of the atelier's view (Machine Fleet 0.12.0).
- **`MachineDef.footprint`** (`Footprint`): the size of a symbol on the floor, standard (whole metres) or its own.
  Absent, as in every atelier saved before: the model's size, unchanged.
- **`Atelier.gridStep`**: the step of the layout grid.
- **`FleetStore.replaceResource`**: a graphics resource's file replaced, its reference kept (audited as an UPDATE, never the file).
- **`Atelier.modelBoxes`** (`ModelBox`, `ModelBoxes`): the box of a GLB model that is clicked and laid out, by model
  reference; absent, the model's `mf-footprint`, else the whole model (Machine Fleet 0.12.0).
- **`DisplayConfig.zones`** and the viewer's own toggle: the zones shown or not.
- **`Atelier.valueAnimations`** (`ValueAnimation`, `ValueAnimations`), **`MachineDef.clipDps`** and the live
  `clipValues` (left out of the saved document): animations of a GLB model that follow a value; `resolveMachine` resolves
  the references in `clipDps` (Machine Fleet 0.12.0).
- **`DisplayConfig.floorMarks`** (`FloorMarks`: `off`, `faults`, `stops`; absent = `DEFAULT_FLOOR_MARKS`, `faults`): the machines
  marked on the floor, set per atelier (Machine Fleet 0.12.0). **`DisplayConfig.floorCurtain`** (absent = shown): a curtain of light
  rising from each mark.
- **Breaking — placement markers removed**: `PlacementMarker`, `Atelier.markers`, `MachineDef.markerId`, `placeFromMarker`,
  `followMarkers`, `nextMarkerNumber`. What an atelier saved of them stays in its document, ignored.
- **`StateMapping.normalState`**, `isNormalState`: the state a machine is expected in (absent: a producing one).
- **`machineMapping`, `machineStateLook`** (`MachineStateLook`): a machine's state read with its own mapping — colour, label,
  normal or not.
- **`FloorMarks`** is `'off' | 'faults' | 'abnormal'`, default `abnormal` (`stops`, never released, is gone).
- **`MachineDef.showName`**: a tag over the machine shows its name; absent, none (Machine Fleet 0.12.0).
- **`AtelierViewPrefs.folded`**: the zones a viewer folded in the machine list of an atelier (Machine Fleet 0.12.0).
- **Breaking — the bubbles of the machines are gone** (Machine Fleet 0.12.0): removed `DisplayConfig.labels`, `alertOnly` and
  `bubblesOnHover`, `MachineDef.bubbleOffset`, `bubbleSize` and `bubbleScale`, `DisplayEntry.inBubble` and
  `DisplaySlot.inBubble`, `Kpi.showInBubble` and `MachineKpi.showInBubble`, the `BUBBLE_*` bounds, and the viewer's own
  bubbles of `bubble-prefs.ts` (`PersonalBubble`, `loadPersonalBubbles`, `savePersonalBubble`). `AtelierDisplayPrefs` and
  `parseViewDisplay` keep `roof` and `zones`. What was saved stays in the stored documents, ignored; the viewer's settings drop
  it at their next write. `DEFAULT_DISPLAY` is `{ roof: true }`.

## 0.3.8 — unreleased

- **`BuildingConfig.sky`** (`SkyConfig`, `SkyPreset`): the sky around the building, chosen per atelier; absent, the
  theme's colours (Machine Fleet 0.11.4).
- **`Viewpoint.filter`, `Viewpoint.states` and `Viewpoint.display`** (`parseViewDisplay`): a saved view keeps the
  filters and the display toggles shown with it; absent in the views
  saved before.
- **`Atelier.modelAnimations`** (`ModelAnimations`, `StateAnimation`): what a GLB model plays in each state.
- **`loadEditPanel` / `saveEditPanel`** (`EditPanelPrefs`): how each user left the atelier's edit panel, in the
  `fleet-views` setting.

## 0.3.7 — unreleased

Requires wui-kit `^0.1.3`.

- **Who calls**: the FleetStore's writes (`/api/fleet` of fleet-closures, else PARA) and its type upgrades
  (`/api/para/dptype/change`) carry the logged-in user's WebUI token (`withAuth()` of wui-kit), so the role
  checks of those routes know the user.

## 0.3.6 — unreleased

- **Live values: the server's messages out of shape left out** (`isDpEmission`): OaRxJsApi's `dpConnect` passes the
  message's `data` on as it is, and a real WinCC OA also sends some that are not `{ dp: [], value: [] }`.
  `connectLots` and `connectChecked` (so `followShared`, `SharedFollowSet` and `GroupedFollow`) no longer pass them
  on: every consumer that folds `dp` by position threw on them — thousands of errors on the Machine Fleet overview
  of a site with 4200 machines. Such a message is no answer either: a lot refused after one is still cut in two.

## 0.3.5 — unreleased

- **Demo atelier with its machine models**: each machine of `DEMO_ATELIER` names the model of its family
  (`familyGlbUrl`) — `dp:MachineFleet3D_Glb_demo_<model>` (`DEMO_MODEL_DP_PREFIX`), graphics-catalogue resources
  made in Blender (winccoa-wui-pages docs/wui-machine-fleet-3d/blender/models/demo/). A project without them keeps
  the procedural models (Machine Fleet 0.11.0).

## 0.3.4 — 2026-12-18

- **Lots checked by subscribing, not by reading** (winccoa-wui-pages#109, `live-dps.ts`): `connectChecked` opens the lots
  of `connectLots` and, when a lot is refused before its first answer (a datapoint missing or not readable), splits it
  in two, again and again, until each name refused is left out alone and reported to `onMissing`; the others are
  followed. The views no longer `dpGet` every datapoint before subscribing.
- **One subscription per group** (winccoa-wui-pages#109): `GroupedFollow` follows named groups of datapoints (e.g. one
  per machine) through `connectChecked`; `sync` keeps open a group whose datapoints did not change, closes the groups
  gone or changed and opens the new ones. A change sends the values of its group only, and a group redone (a machine
  reassigned by a reference) leaves the others as they are.
- **An atelier saved without its live values** (winccoa-wui-pages#109, `persisted.ts`): `persistedAtelier` (with
  `persistedMachine`, `persistedKpi`, `MACHINE_LIVE_FIELDS`) leaves out what a view receives live — the value of a line
  read from a datapoint, the work order, operation, alarm code, stop cause, server KPIs, ALI risk, tilt — and keeps
  the configuration, the fixed values and the state; `FleetStore.saveAtelier` writes it. The document, which travels
  whole on the WebSocket at each read and each save, is lighter.
- **One atelier read alone** (winccoa-wui-pages#109): `FleetStore.getAtelier` reads the document of that atelier only,
  no longer every atelier's.

## 0.3.3 — 2026-12-17

- **Live subscriptions in lots of at most 100 datapoints** (winccoa-wui-pages#107, `live-dps.ts`): `connectLots` opens
  one `dpConnect` per lot of `DP_CONNECT_MAX` (100) names, each name once, and merges them; a lot in error ends alone
  (reported to `onError`), the others go on. A multi-datapoint `dpConnect` sends every value of its list at each change
  of one of them: an atelier of a few hundred bindings sent them all at each change, and one name in error took the
  whole list down.
- **A table followed once for the whole page** (winccoa-wui-pages#107): `followShared` opens one `dpConnect` per
  datapoint shared by every view of the page that follows it (the last value given at once to a late follower, closed
  with its last follower), `SharedFollowSet` follows exactly the tables a view needs across its resubscriptions. A
  table (the article catalogue of a line's `lookup`, winccoa-fra-msp-stma#373) no longer travels in a lot, whole, at
  each change of a state or a parameter.
- **A line shown through a segment of its value** (winccoa-wui-pages#107, `lookup.ts`): `Kpi.segment` (`KpiSegment`:
  separator and index, counted from 0), `segmentValue`, e.g. the contract as the 2nd segment of an MSP article id —
  no table followed. It replaces the line's `lookup` when both are set; `isTranslated`, `translatedValue` and
  `lineTable` (the table a line follows, none for a segment) give the views one rule. Tested against the contract the
  real catalogue gives for each of its articles.

## 0.3.2 — 2026-12-01

- **A viewer's own bubbles** (winccoa-fra-msp-stma#400, `bubble-prefs.ts`): `loadPersonalBubbles` / `savePersonalBubble`
  keep, per atelier and machine, the offset and size of a bubble the viewer moved or resized outside edit mode, in their
  WinCC OA user settings (`fleet-ateliers`, next to the display toggles and the last view, which they never erase).
- **Who saved an atelier** (winccoa-fra-msp-stma#402): `Atelier.revision`, `updatedBy`, `updatedAt`, `updatedClient`, set at each
  save by the atelier view; `currentUserName()` (`fleet-settings-service.ts`) gives the logged-in user's name.

## 0.3.1 — 2026-11-25

- **A symbol without a state value is not connected, never in production** (winccoa-fra-msp-stma#370): `NO_DATA_STATE` (key `disconnected`,
  the one of the "not connected" colour), counted and shown as not connected by `isDisconnected` and
  `fleetStats`, labelled "Non connectée" by `stateLabel`.
- **A viewer's last view of an atelier** (winccoa-fra-msp-stma#367, `bubble-prefs.ts`: `loadViewPrefs` / `saveViewPrefs`, user setting
  `fleet-ateliers`, next to the display toggles): camera, 2D / 3D mode and machine panel.
- **References in a symbol's bindings** (winccoa-fra-msp-stma#376): `MachineDef.refDps`; `state-eval.ts` `refDpsOf`, `refTargets`,
  `usesRef`, `refValue`, `resolveBinding`, `resolveMachine` (a copy of the symbol with its bindings as its references
  name them now); `machineLiveState` resolves them through the cache it reads.
- **Stop-cause slots of a machine's controller** (winccoa-fra-msp-stma#375): `MachineDef.stopCauseTargets` (`StopCauseTargets`).
- **Archive group of the states** (winccoa-fra-msp-stma#374): `FleetModuleSettings.stateArchiveGroup`, kept by `parseModuleSettings`.
- **Where the site serves its machines** (winccoa-fra-msp-stma#381): `FleetModuleSettings.siteSymbolsUrl`, a path of this web server
  only (`sitePath`); `MachineDef.workcenter` and `group`, as a workcenter's export gives them.
- **A line value translated through a table** (winccoa-fra-msp-stma#373, `lookup.ts`): `Kpi.lookup` (`KpiLookup`: the table's
  datapoint, the key and the field), `lookupValue`, `lineDps`; tested on a real MSP article catalogue against the
  contract the 2.2.0 supervision derived for each article.
- **Bubbles sized by their box** (winccoa-fra-msp-stma#371): `MachineDef.bubbleSize` (width, height in px) and its bounds; `bubbleScale`
  is kept for the bubbles resized before.

## 0.3.0 — 2026-11-05 (SDS 2.2)

**Upgrade.** The fleet pages move to `^0.3.0` together (machine-fleet-3d 0.6.0, fleet-closures,
fleet-kpi-analysis and fleet-stop-analysis 0.3.0). A page that declares fleet-closures imports
`data/guarded-writes.js` for its writes to go through `/api/fleet`.

- **States from several inputs, recorded by Machine Fleet** (winccoa-fra-msp-stma#339): `StateMapping.inputs`,
  `StateRule.when` (conditions with `not`), `CAUSE_STATE` / `causeStates`, `MachineDef.inputDps`, `stopCauseDps`,
  `declaredState`; `state-eval.ts` (`evaluateState`, `liveTargets`, `liveState`, `machineLiveState`,
  `stateRecordDpes`, `isAnalysable`…) with its shared cases `state-eval.cases.json`. The stop analysis
  (`collectMachines`, `nonProductionIntervals`…) reads the recorded history (`MachineFleet3D_State_<symbol>`, state
  keys). `FleetStore.declareState`: the declared state written and traced with its reason.
- **Several stop-cause catalogues** (#74): `StopCauseCatalog { id, name, causes, isDefault }`, one
  datapoint each of type `MachineFleet3D_StopCauses` (`json`: the causes, a plain list; `name`, added to
  the type at the first save through `dptype/change`). The default one is `MachineFleet3D_StopCauses`
  itself, the single catalogue of before, unchanged for its readers; another is
  `MachineFleet3D_StopCauses_<id>`. A machine names its own with `stopCatalogId`, else the default.
  `FleetStore.listCatalogs` / `saveCatalogs` (a catalogue removed: its datapoint deleted);
  `stop-catalogs.ts` (`catalogsFromDps`, `catalogFor`, `causesFor`…); the stop-causes window chooses,
  creates, duplicates, renames and deletes catalogues (not the default one), and makes one the default (name and
  causes swapped with the default's, on a second click); a catalogue not saved yet takes its id, which names its
  datapoint, from its name as it is renamed; `collectMachines` / the stop
  analysis give each machine its catalogue, its causes kept apart from another catalogue's (`<id>:<code>`).
- **`FleetStore` no longer names `/api/fleet`**: its writes go to PARA unless a page imported
  `data/guarded-writes.js` (the pages that declare fleet-closures), which routes them through `/api/fleet`
  when it answers (`write-routing.ts`). A page embedding a fleet view without that module (the
  workcenters' "Vue machine fleet") thus calls no fleet-closures backend, and wui-toolkit's
  `wuiPage.requires` check passes without declaring it.
- **No cause given by hand to a stop** (#75): the workcenter gives it, the fleet shows the cause
  history it reads. `StopQualification`, `applyQualifications`, `qualificationAt` and
  `FleetStore.listQualifications` / `saveQualification` are gone, with `MachineFleet3D_StopQualifications`.
- **"Îlot" is a filter again**: the îlot (a location in the plant) is one of the filters the
  SDS 2.2 acceptance requires, beside UAP and activity (SL-ORG-01, SL-LOB-05). Only the
  "Workcenter" dimension stays out of the filters (#66).
- Stop causes window: import with the arrow down, export with the arrow up, as in Machine Fleet.
## 0.2.1 — 2026-11-05

- `opening-view.ts` (#70): opening view types and bounds, the module settings
  (`MachineFleet3D_Settings`), the opening order (`resolveOpeningView`), and the pure framing of a
  box of symbols for a mode, a tilt, a front side and a margin (`frameOpeningView`, unit-tested).
- `Atelier.opening` (front side, own view); `FleetStore.readModuleSettings` /
  `saveModuleSettings` (through `/api/fleet`, traced in `AuditTrail_Fleet`).

## 0.2.0 — 2026-11-04 (SDS 2.2)

**Upgrade.** The pages using this kit move to `^0.2.0` together (machine-fleet-3d 0.4.0,
fleet-closures / fleet-kpi-analysis / fleet-stop-analysis 0.2.0, production-orders /
thermal-reports 0.1.2).

- **States**: a state mapping may declare its own states (key, label, colour, producing or
  not) — five-state supervisions (SL-ETA-01); a state may be taken **out of the opening
  time** (`outsideOpening`, SL-TRS-01). Without them, the four built-in states apply as before.
- **Minimum stop per machine** (`MachineDef.minStopSec`): shorter non-producing periods count
  as production (SL-TRS-01, SL-TDB-03/04).
- **Stop causes** are classified planned or unplanned; a cause already classified
  "production" keeps its class (data unchanged) (SL-ARR-01).
- **Closures**: a global set of non-worked periods (`ClosureConfig.global`), a machine's
  effective set being global ∪ atelier ∪ machine (SL-TRS-02).
- **Writes checked on the server**: `FleetStore` writes through `/api/fleet`
  (wui-fleet-closures) when it answers — each write checked against its role (SL-NF-10) —,
  else through `/api/para` as before.
- **User settings**: `user-settings.ts` / `fleet-settings-service.ts` keep each user's
  filters, bubbles, display toggles and selections in their WinCC OA user settings
  (`_usr_<id>_WUI_MF_*`, through `/api/ai/fleet/settings` of machine-fleet-3d); the choices a
  browser kept move to the account on first load. `user-views.ts`: personal viewpoints and
  default page (#60).
- **No work-centre notion** (#66): the tag dimensions Îlot / Workcenter are neither offered
  nor filtered on; `MachineDef.group` is gone.
- Dialogs no longer close when a text selection is released outside their panel (#54).

Earlier versions: see the git history (`libs/wui-fleet-core`).
