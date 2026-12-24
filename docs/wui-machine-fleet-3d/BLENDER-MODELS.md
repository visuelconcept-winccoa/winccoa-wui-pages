<!-- SPDX-FileCopyrightText: 2026 VISUEL CONCEPT -->
<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Making machine models in Blender for Machine Fleet 3D

How to model a new machine in Blender so that Machine Fleet shows it light, recoloured to the
machine's paint, with a state light and a run animation — and how to get the file to the page.

The building's steel frame and cladding relief can come from Blender too (§ 7); the demo atelier's
machines are Blender models (§ 8).

The models are **never bundled with the npm package** (`@visuelconcept-winccoa/wui-machine-fleet-3d`):
the page loads them at run time, from a datapoint or from the web server (§ 5). The examples of
this guide live in this folder only ([`blender/`](blender/)), not in `libs/`.

## 1. What the page does with a model

| In the GLB | Machine Fleet does | Code |
|---|---|---|
| any mesh | shows it, casts and receives shadows; a model over 100 m is taken as millimetres (× 0.001); recentred on X/Z, set on the floor | `scene-controller.ts` `placeGlb` |
| material named **`mf-accent`** | repaints it with the machine's colour (`MachineDef.color`); each machine gets its own copy of that material only | `model-instance.ts` |
| empty named **`mf-led`** | adds the state light there: a small emissive cylinder (r 7.5 cm, h 24 cm, axis Y) in the colour of the machine's state (disconnected included) | `model-instance.ts` |
| animation named **`mf-run`** (else the first one) | plays it in a loop while the machine is producing (`StateDef.running`), paused otherwise, at 30 frames a second; each machine starts at a random time; only the 100 nearest machines in view play it at a time, the others hold their pose | `model-instance.ts`, `scene-controller.ts` |
| object named **`mf-footprint`** | is not drawn: its box is the model's box — the one clicked, and the one laid out on the floor (the symbol's size, its standard size) — instead of the whole model's; a door that opens, a pipe or a ladder outside it neither counts on the floor nor takes the click of the symbol beside. Without it, the whole model. The atelier may set its own box for the model (edit panel, Symbol tab, « Model box ») | `scene-controller.ts` `placeGlb`, `layout/model-box.ts` |
| any other animation | offered in the edit panel (Symbol tab, « Animations »), to be played in a state: in a loop, or once then holding its last pose; one gives way to the other in 0.4 s | `model-instance.ts`, `state-animations.ts` |
| any animation, made to **follow a value** | the atelier may make it follow a datapoint instead (Symbol tab, « Animations following a value »): the value sets the frame — a range from the first frame to the last, the same for every symbol of the model, and each symbol's own datapoint; a new value is reached smoothly (0.2 s). A state no longer plays it | `model-instance.ts`, `value-animations.ts` |
| other materials, nodes | shown as they are | |

Nothing is required: a GLB without these names shows as it is, still and unrecoloured.

**One model, many machines.** A model is loaded and parsed once per view, whatever the number of
machines that show it (`model-cache.ts`): the machines share its geometry, materials and textures
(only `mf-accent` is copied per machine). Twenty presses of one model cost one model in memory.

**Rendering on demand.** The view draws a frame only when something changes, and at most 30 times a
second while a machine in view plays `mf-run`; a view where nothing moves draws nothing. An animation
therefore costs only while it plays: keep `mf-run` for machines that actually move. The moving parts
cast their shadow where they stood when the shadow was last drawn (camera or scene changed): the
shadow is not drawn again for the animation. Only the nodes the clip animates are recomputed at a
frame, the rest of the model is placed once.

## 2. Modelling rules

Units and axes:
- **metres**, real size (a press is ~3 m high, not 300);
- Blender's **−Y is the machine's front** (it becomes +Z in three.js after the glTF export, the
  side the operator faces), +Z up;
- the origin at the centre of the footprint, on the floor (the page recentres anyway).

Budget (one machine, after compression — § 4):

| | Target | Why |
|---|---|---|
| file (gzip) | ≤ 15 KB, 50 KB at most | an atelier loads every distinct model at opening |
| triangles | ≤ 5 000 (a robot: ≤ 15 000) | a 200-machine atelier must stay smooth on an integrated GPU |
| meshes | 1 for the fixed body + 1 per moving part | every mesh is one draw call per frame |
| materials | ≤ 6 per model, shared across models (`mf-steel-dark`, `mf-metal`…) | one draw call per material per mesh |

How to stay in budget and still read well at 10–40 m:
- **build each part as one mesh** per material: in the example script, `Part` accumulates boxes and
  cylinders in one bmesh, so the whole body of a press is one mesh with 3–4 materials;
- **bevel** the edges a little (a 2–4 cm chamfer, 2 segments) and use **weighted normals**: edges
  catch the light, the volume reads, for a few triangles;
- **bake the ambient occlusion** into a colour attribute `ao` ([`blender/bake_ao.py`](blender/bake_ao.py), modifiers
  applied): joints, recesses and the foot of the machine darken, at no cost in the page (three.js multiplies the
  vertex colour into the materials). About 4 bytes a vertex; export with `export_vertex_color="ACTIVE"`;
- cylinders: 10–16 segments; no subdivision surface, no booleans left unapplied;
- **no textures**: colour, roughness and metalness carry the look (the compressor below keeps no
  UVs). Light-emitting parts (a furnace window, a screen) use an emissive colour;
- separate the parts that move (a door, a ram, a carriage) as their own meshes, parented to the
  body, with their origin where they pivot or slide.

## 3. Conventions in Blender

- **`mf-accent`** — the material of the machine's paint (body, guards). Base colour = the default
  paint; Machine Fleet replaces it with the machine's colour when one is set.
- **`mf-led`** — an **empty** where the state light goes, typically at the top of a signal tower
  (`signal_tower()` in the example). Its local Z in Blender (Y once exported) is the light's axis.
  Do not model the light itself.
- **`mf-run`** — the run cycle, **looping** (last key = first key). Name the action `mf-run`; when
  several objects are animated, name their actions `mf-run.door`, `mf-run.ram`…: Blender exports one
  animation per action, `glbpack.py` gathers those with the same name before the dot. Keep it short (2–8 s at 24 fps) and the keys few; use linear
  interpolation for constant motions (a belt, a turntable).
- **other animations** — as many as the machine has things to show (`alarm`, `door-open`…), named the
  same way, each with its own actions (`alarm.beacon`). They are given to the states in the edit panel, for every
  machine with this model and this state mapping. Notes:
  - an animation played **once** ends on the pose to keep (a hood open); it need not loop;
  - give each animation keys only for what it moves: the parts it leaves alone go back to where the model has them;
  - keep an action that is not the active one with a **fake user**, or push it to an NLA track: Blender exports
    the actions it can tie to an object;
  - states that last (stopped, not connected) are best left « Still »: an animation there makes the view draw all the time.
- **animations that follow a value** (a door that opens, a carriage along its rail, a tilt, a lift): one motion from
  one end to the other — the first frame at the lowest value, the last at the highest —, **linear** interpolation so that
  the frame is proportional to the value, keys on what that motion moves only. While its value is known, the nodes it
  moves are its own: `mf-run` or a state's animation may move them too (a welding arc that blinks in `mf-run`, its
  own `arc` animation from off to full) — they follow the value on a machine that has one, the state's animation on
  the others. Name it after what it shows (`door`, `carriage`): the edit panel lists it, the
  atelier sets the range (0–100 % for a door, 0–90° for a tilt…) and each symbol's datapoint.
- **`mf-footprint`** (optional) — a **box mesh** (a cube scaled to size, any material) around what counts of the
  machine: its body and what an operator clicks, not a door that opens, a pipe or a ladder that sticks out. Only its
  box is read: its shape and material do not matter, and the page does not draw it. Keep it on the floor (its bottom at
  Z = 0 in Blender) unless the machine stands raised. With gltfpack, `-kn` keeps it (without it, gltfpack may merge it
  into the body).
- Material names are free otherwise; reusing the example's names (`mf-steel-dark`, `mf-metal`,
  `mf-base`, `mf-rubber`, `mf-glow`, `mf-screen`, `mf-safety`) keeps the ateliers consistent.

The example script [`blender/example_models.py`](blender/example_models.py) builds three machines
following these rules (a furnace with a door cycle, a press with a ram stroke, a conveyor with
moving parts). Run it in Blender's Python console:

```python
ns = {}
exec(open(r"<repo>/docs/wui-machine-fleet-3d/blender/example_models.py", encoding="utf-8").read(), ns)
print(ns["build_all"]())   # one collection per machine: MF_Four, MF_Presse, MF_Convoyeur
```

Copy a `build_*` function to start a new machine.

## 4. Export and compress

Export one machine (its collection) as **glTF binary**:

```python
import bpy
coll = bpy.data.collections["MF_Presse"]
bpy.ops.object.select_all(action="DESELECT")
for o in coll.all_objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=r"C:\models\presse-raw.glb",
    export_format="GLB",
    use_selection=True,
    export_apply=True,            # modifiers (bevels…) applied
    export_yup=True,
    export_animations=True,
    export_cameras=False,
    export_lights=False,
    export_materials="EXPORT",
    export_vertex_color="ACTIVE",   # the baked occlusion (`ao`), when there is one
)
```

If another object of the file already bears the name `mf-led`, Blender exports this one as
`mf-led.001` and the page will not find it: rename the other one during the export.

Then **compress** — positions and normals quantised (`KHR_mesh_quantization`) and meshopt-compressed
(`EXT_meshopt_compression`), which the page decodes (three's `MeshoptDecoder`). Either:
- [`gltfpack`](https://github.com/zeux/meshoptimizer/tree/master/gltf) when you have it:
  `gltfpack -i presse-raw.glb -o presse.glb -cc -kn -km` (`-kn -km`: keep the `mf-led` node and the
  `mf-accent` material names); or
- [`blender/glbpack.py`](blender/glbpack.py), inside Blender, with nothing to install (it uses the
  meshopt library Blender ships):

  ```python
  exec(open(r"<repo>/docs/wui-machine-fleet-3d/blender/glbpack.py", encoding="utf-8").read())
  print(pack(r"C:\models\presse-raw.glb", r"C:\models\presse.glb"))   # sizes: raw, gzip, json, bin
  ```

  With actions named freely and a run cycle only: `pack(src, dst, clip_name="mf-run")` gathers everything into it.

  `glbpack` keeps positions, normals, vertex colours (`COLOR_0`, RGB on 8 bits: the baked occlusion), indices,
  nodes, materials and animations (gathered by name) — **no UVs, textures or skins**, and at most 65 535 vertices per
  mesh primitive. Outside these limits, use gltfpack.

Typical result for the examples: furnace 30 KB (12 KB gzip), press 23 KB (11 KB gzip), conveyor
46 KB (12 KB gzip), from 55–100 KB raw.

**Check before shipping**: drop the GLB on <https://gltf-viewer.donmccurdy.com/> (or three.js'
editor): the model stands on the floor, faces +Z, the `mf-led` node, the `mf-run` animation and
the others are listed, the file size is in budget.

## 5. Getting the model to the page (not in the npm package)

A machine shows a model through `MachineDef.glbUrl` (with `type: 'glb'`) or, for every machine of a
family that has no model of its own, `MachineDef.familyGlbUrl`. The reference is either:

1. **a `dp:` resource** — imported in the page (graphics catalogue → import a GLB): the file is
   stored base64 in a `MachineFleet3D_Glb` datapoint and the machine refers to it as
   `dp:MachineFleet3D_Glb_<name>`. Nothing to deploy, travels with the project's datapoints; read
   once per opened view. Best for project-specific machines.
2. **a URL served by the WebUI web server** — copy the file where the web server serves the page's
   static files, beside its own assets (the billboard icons are served from
   `data/dashboard-wc/semifab-icons/`), e.g. a `data/dashboard-wc/models/` folder, and refer to it by
   its absolute path (`/data/dashboard-wc/models/presse.glb`, or any `http(s)://` URL the browser may
   fetch). Cached by the browser, shared by every atelier. Best for a library of standard machines.

A new version of a model imported in the catalogue replaces the file of its resource (catalogue, « Replace the file » on its card):
its reference stays, so the symbols showing it, and the box and animations set for it in the ateliers, are kept. Importing it again
would make a new resource, the symbols still showing the former one.

Either way the file stays out of the page's bundle and package: a site that uses no model downloads
none, and a model can be changed without rebuilding the page.

The three example GLBs ([`blender/models/`](blender/models/)) can be imported as they are to try
the conventions.

## 6. Checklist for a new machine

- [ ] metres, front = −Y in Blender, on the floor;
- [ ] body = one mesh, moving parts = one mesh each, ≤ 6 materials, ≤ 5 000 triangles;
- [ ] paint material named `mf-accent`; empty `mf-led` at the signal tower's top;
- [ ] a box mesh `mf-footprint` around the body, if a part sticks out (a door, a pipe, a ladder);
- [ ] looping action `mf-run` (if the machine moves);
- [ ] exported GLB, compressed (gltfpack `-cc` or glbpack), ≤ 15 KB gzip;
- [ ] checked in a glTF viewer; imported in the catalogue or copied on the web server;
- [ ] in the page: the machine takes its colour, its light follows its state, it moves only while producing.

## 7. Building kit (optional)

The building itself can take parts made in Blender too: the steel frame of a **shed-roof** building
and the relief of its cladding. Three files, served by the web server in
`data/dashboard-wc/machine-fleet-3d/building/` (`BUILDING_KIT_BASE` in `scene/building-kit.ts`), never
in the package:

| File | Content |
|---|---|
| `frame.glb` | five meshes, named `mf-post`, `mf-plate`, `mf-truss`, `mf-purlin`, `mf-gutter` |
| `clad-normal.png` | relief of one 1 m tile of ribbed cladding (4 ribs), normal map |
| `clad-ao.png` | occlusion of the same tile (AO map) |

When the three files are there, a shed-roof building is built with them; otherwise, and for flat or
monoslope roofs, the procedural frame and cladding stay. A reference kit (6 KB + 1 KB) is in
[`blender/building/`](blender/building/): copy the folder to the web server to use it.

The page lays the parts out as instances and stretches them to the building, so each part is modelled
at a unit size, in metres (Blender's Z up, the length of the building along X):

| Part | Modelled as | Laid out |
|---|---|---|
| `mf-post` | a post **1 m high**, its foot at Z = 0 | at every column, scaled to the eaves height |
| `mf-plate` | the base plate, on the floor | at the foot of every post |
| `mf-truss` | a lattice segment **2 m long along Blender's −Y** (Z in three), centred | end to end along each rafter (turned to the pitch) and along the tie, 0.45 m above the eaves |
| `mf-purlin` | a section **1 m long along X**, centred | every ~2 m up each slope and at the ridge, scaled to the building's length |
| `mf-gutter` | a section **1 m long along X**, centred | along each wall line, at the eaves |

The cladding textures are a 1D profile (512 × 4 px is enough): bake the normal and the ambient
occlusion of a 1 m strip of ribbed sheet in Cycles. Keep the files small: the reference kit weighs
9 KB.

Export and compress `frame.glb` as a machine (§ 4); the material names do not matter, the page gives
the parts the building's own materials (column colour of the atelier for the posts). Blender's
numbered names (`mf-post.001`) are understood.

## 8. The demonstration atelier's models

The demo atelier (`DEMO_ATELIER`, wui-fleet-core `demo-layout.ts`, and its copy
`libs/wui-machine-fleet-3d/mock/demo-ateliers.json`) gives each machine the model of its family
(`familyGlbUrl`) as a **`dp:` resource of fixed name**, `dp:MachineFleet3D_Glb_demo_<model>`:

| Model | Machine(s) | File |
| --- | --- | --- |
| `four-600`, `four-300` | furnaces 600 T and 300 T (guillotine door; also `alarm` and `door-open`) | [`four-600.glb`](blender/models/demo/four-600.glb), [`four-300.glb`](blender/models/demo/four-300.glb) |
| `robot` | welding robot (articulated arm) | [`robot.glb`](blender/models/demo/robot.glb) |
| `positionneur` | welding positioner (welded frame turning) | [`positionneur.glb`](blender/models/demo/positionneur.glb) |
| `tour-l` | CNC lathe, long (spindle turning, carriage) | [`tour-l.glb`](blender/models/demo/tour-l.glb) |
| `fraiseuse` | vertical mill (table, spindle) | [`fraiseuse.glb`](blender/models/demo/fraiseuse.glb) |
| `scie` | horizontal band saw (bow coming down) | [`scie.glb`](blender/models/demo/scie.glb) |
| `brocheuse` | vertical broaching machine (ram stroke) | [`brocheuse.glb`](blender/models/demo/brocheuse.glb) |
| `ressuage` | penetrant-test line (basket dipped in each tank) | [`ressuage.glb`](blender/models/demo/ressuage.glb) |

26–38 KB each, one `mf-run` cycle of 8 s (the furnaces have two more animations, to try the states'), sizes of the procedural models they replace (the layout
stays as it is). [`blender/demo_models.py`](blender/demo_models.py) builds them (scene `MF_Demo`) and
exports them (`export_all`), with the helpers of `example_models.py` and `glbpack.py`; the robot is the
one of the Blender comparison, kept as it is.

- **`wui dev`** — the site's mock ([`mock/fixtures.json`](../../mock/fixtures.json), the project's own
  data, in no package) has the nine `MachineFleet3D_Glb_demo_*` datapoints, listed in the catalogue;
  their `.data` is the path of the file in this folder, which `wui dev` serves. The page reads them as
  any imported model.
- **A project** — the demo imported into an empty project shows its procedural models: a family model
  whose resource does not exist leaves the machine as it is. The Blender models appear once the
  project has the nine datapoints of type `MachineFleet3D_Glb` under these names, their `.name` a label
  and their `.data` either the GLB as a `data:model/gltf-binary;base64,…` URL (what the catalogue's
  import writes) or the URL of the file served by the web server (§ 5, e.g.
  `/data/dashboard-wc/machine-fleet-3d/models/robot.glb`).
