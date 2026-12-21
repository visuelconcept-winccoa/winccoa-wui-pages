# SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
# SPDX-License-Identifier: AGPL-3.0-only
#
# Example Machine Fleet models built in Blender (furnace, press, conveyor) — see ../BLENDER-MODELS.md.
# Runs inside Blender: ns = {}; exec(open(path, encoding="utf-8").read(), ns); print(ns['build_all']())
# Machine Fleet conventions: material mf-accent (recoloured), empty mf-led (state light), clip mf-run.
# Machine front = -Y in Blender (= +Z in three.js after the glTF export).
import bpy, bmesh, math
from mathutils import Matrix, Vector

SCENE = "MF_Examples"


def srgb(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def mat(name, hexcol, rough=0.5, metal=0.0, emit=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*srgb(hexcol), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*srgb(hexcol), 1)
        b.inputs["Emission Strength"].default_value = emit
    else:
        b.inputs["Emission Strength"].default_value = 0.0
    return m


def materials():
    return {
        "accent": mat("mf-accent", 0xC64D3A, 0.45, 0.25),
        "dark": mat("mf-steel-dark", 0x4A5263, 0.5, 0.7),
        "metal": mat("mf-metal", 0xC8CCD4, 0.32, 0.9),
        "base": mat("mf-base", 0x3A3F4C, 0.9, 0.05),
        "rubber": mat("mf-rubber", 0x1E2228, 0.8, 0.0),
        "glow": mat("mf-glow", 0xFF6A1F, 0.3, 0.0, 6.0),
        "screen": mat("mf-screen", 0x3B82F6, 0.2, 0.0, 2.0),
        "safety": mat("mf-safety", 0xF5B700, 0.5, 0.1),
        "part": mat("mf-part", 0xB08A5A, 0.85, 0.0),
    }


class Part:
    """Un maillage (un nœud glTF) construit pièce par pièce dans un seul bmesh."""

    def __init__(self, name):
        self.name, self.bm, self.mats = name, bmesh.new(), []

    def _mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def _finish(self, before, m, bevel, segs=2):
        new = [f for f in self.bm.faces if f not in before]
        if bevel > 0:
            edges = {e for f in new for e in f.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(50)}
            if edges:
                res = bmesh.ops.bevel(self.bm, geom=list(edges), offset=bevel, segments=segs, profile=0.5,
                                      affect="EDGES", clamp_overlap=True)
                new = [f for f in self.bm.faces if f not in before]
        i = self._mi(m)
        for f in new:
            f.material_index = i
            f.smooth = True

    def box(self, size, loc, m, bevel=0.03, rot=None):
        before = set(self.bm.faces)
        M = Matrix.Translation(loc) @ (rot.to_4x4() if rot else Matrix()) @ Matrix.Diagonal((*size, 1))
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=M)
        self._finish(before, m, bevel)

    def cyl(self, r, h, loc, m, axis="Z", r2=None, seg=20, bevel=0.02):
        before = set(self.bm.faces)
        R = {"Z": Matrix(), "X": Matrix.Rotation(math.pi / 2, 4, "Y"), "Y": Matrix.Rotation(math.pi / 2, 4, "X")}[axis]
        M = Matrix.Translation(loc) @ R
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r,
                              radius2=r if r2 is None else r2, depth=h, matrix=M)
        self._finish(before, m, bevel, 1)

    def obj(self, coll, parent=None):
        me = bpy.data.meshes.new(self.name + "-geo")
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        me.set_sharp_from_angle(angle=math.radians(60))
        o = bpy.data.objects.new(self.name + "-geo", me)
        coll.objects.link(o)
        o.parent = parent
        wn = o.modifiers.new("wn", "WEIGHTED_NORMAL")
        wn.keep_sharp = True
        return o


def empty(name, coll, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.3
    e.location = loc
    e.parent = parent
    coll.objects.link(e)
    return e


def collection(name):
    sc = bpy.data.scenes[SCENE]
    c = bpy.data.collections.get(name)
    if c:
        for o in list(c.objects):
            bpy.data.objects.remove(o)
    else:
        c = bpy.data.collections.new(name)
        sc.collection.children.link(c)
    return c


def signal_tower(p, M, x, y, z0, h=0.9):
    """Colonne lumineuse : mât + embase ; le voyant lui-même est ajouté par le code sur mf-led."""
    p.cyl(0.035, h, (x, y, z0 + h / 2), M["dark"], seg=10, bevel=0)
    p.cyl(0.07, 0.06, (x, y, z0 + 0.03), M["dark"], seg=12, bevel=0.01)
    p.cyl(0.075, 0.08, (x, y, z0 + h + 0.04), M["dark"], seg=12, bevel=0.01)
    return (x, y, z0 + h + 0.08 + 0.14)


def keys(obj, path, frames, index=None):
    for f, v in frames:
        if index is None:
            setattr(obj, path, v)
            obj.keyframe_insert(path, frame=f)
        else:
            getattr(obj, path)[index] = v
            obj.keyframe_insert(path, index=index, frame=f)
    if obj.animation_data and obj.animation_data.action:
        act = obj.animation_data.action
        for fc in _fcurves(act):
            for k in fc.keyframe_points:
                k.interpolation = "BEZIER"
                k.easing = "AUTO"


def _fcurves(act):
    # Blender 4.4+ : actions par couches/canaux ; versions antérieures : act.fcurves
    if hasattr(act, "fcurves") and len(act.fcurves):
        return list(act.fcurves)
    out = []
    for layer in getattr(act, "layers", []):
        for strip in layer.strips:
            for cb in strip.channelbags:
                out += list(cb.fcurves)
    return out


# ---------------------------------------------------------------- four
def build_four(M):
    c = collection("MF_Four")
    root = empty("mf-four", c)
    s = Part("mf-four")
    s.box((5.6, 4.6, 0.25), (0, 0, 0.125), M["base"], 0.04)
    s.box((4.6, 3.6, 3.0), (0, 0, 1.75), M["accent"], 0.06)
    for z in (1.0, 2.6):
        s.box((4.72, 3.72, 0.12), (0, 0, z), M["dark"], 0.02)
    for x in (-2.3, 2.3):
        for y in (-1.8, 1.8):
            s.box((0.2, 0.2, 3.06), (x, y, 1.78), M["dark"], 0.02)
    # roof : capot technique + cheminée
    s.box((3.6, 2.6, 0.35), (0, 0.3, 3.43), M["dark"], 0.04)
    s.cyl(0.32, 2.6, (1.45, 0.9, 4.9), M["dark"], seg=20)
    s.cyl(0.42, 0.14, (1.45, 0.9, 3.66), M["dark"], seg=20)
    s.cyl(0.5, 0.28, (1.45, 0.9, 6.32), M["dark"], r2=0.08, seg=20)
    # ouverture de porte : cadre, rails guillotine, poutre haute, moteur de levage
    s.box((3.2, 0.18, 2.5), (0, -1.86, 1.5), M["dark"], 0.03)
    s.box((2.7, 0.05, 2.0), (0, -1.96, 1.38), M["glow"], 0)
    for x in (-1.58, 1.58):
        s.box((0.16, 0.22, 5.0), (x, -2.02, 2.75), M["dark"], 0.02)
    s.box((3.5, 0.3, 0.26), (0, -2.02, 5.3), M["dark"], 0.03)
    s.cyl(0.16, 0.5, (0.9, -2.02, 5.6), M["metal"], axis="X", seg=16)
    s.box((0.36, 0.3, 0.3), (0.5, -2.02, 5.6), M["dark"], 0.02)
    # armoire de commande + IHM + colonne lumineuse
    s.box((0.95, 0.6, 1.9), (-3.15, -1.0, 1.2), M["dark"], 0.03)
    s.box((0.55, 0.03, 0.36), (-3.15, -1.31, 1.55), M["screen"], 0)
    s.box((0.1, 0.08, 0.1), (-3.0, -1.32, 1.0), M["safety"], 0.01)
    led = signal_tower(s, M, -3.4, -0.85, 2.15, 0.7)
    s.cyl(0.07, 0.75, (-2.7, -0.6, 0.6), M["metal"], axis="X", seg=10, bevel=0)
    geo = s.obj(c, root)
    empty("mf-led", c, led, root)
    # porte guillotine (animée)
    door = empty("mf-door", c, (0, -2.08, 1.5), root)
    d = Part("mf-door")
    d.box((3.0, 0.22, 2.4), (0, 0, 0), M["metal"], 0.04)
    for z in (-0.7, 0.0, 0.7):
        d.box((2.86, 0.06, 0.1), (0, -0.13, z), M["dark"], 0.01)
    d.cyl(0.26, 0.05, (0, -0.15, 0.35), M["glow"], axis="Y", seg=20, bevel=0)
    d.cyl(0.34, 0.06, (0, -0.13, 0.35), M["dark"], axis="Y", seg=20, bevel=0.01)
    d.obj(c, door)
    # cycle de 8 s : ouverture, chargement, fermeture, cuisson
    keys(door, "location", [(1, 1.5), (24, 1.5), (48, 3.8), (120, 3.8), (144, 1.5), (192, 1.5)], index=2)
    return c


# ---------------------------------------------------------------- presse
def build_presse(M):
    c = collection("MF_Presse")
    root = empty("mf-presse", c)
    s = Part("mf-presse")
    s.box((3.0, 2.4, 0.22), (0, 0, 0.11), M["base"], 0.04)
    s.box((2.3, 1.7, 0.9), (0, 0, 0.67), M["accent"], 0.05)
    for x in (-1.12, 1.12):
        s.box((0.46, 1.7, 3.5), (x, 0, 1.97), M["accent"], 0.05)
        s.box((0.08, 0.5, 2.2), (x * 0.84, 0, 2.3), M["metal"], 0.01)
    s.box((2.8, 1.9, 0.95), (0, 0, 4.18), M["accent"], 0.06)
    s.cyl(0.5, 0.55, (0, 0, 4.92), M["metal"], seg=24)
    s.cyl(0.56, 0.08, (0, 0, 5.22), M["dark"], seg=24)
    s.box((0.8, 0.6, 0.55), (-0.9, 0.55, 4.93), M["dark"], 0.03)
    s.cyl(0.05, 0.9, (-0.45, 0.55, 5.0), M["metal"], axis="X", seg=8, bevel=0)
    s.box((1.9, 1.35, 0.12), (0, 0, 1.18), M["metal"], 0.02)
    s.box((1.0, 0.8, 0.25), (0, 0, 1.365), M["dark"], 0.02)
    # barrières immatérielles + garde-corps jaunes
    for x in (-0.95, 0.95):
        s.box((0.08, 0.08, 1.6), (x, -1.05, 1.92), M["safety"], 0.01)
    # pupitre bimanuel
    s.cyl(0.05, 1.0, (1.75, -1.2, 0.5), M["dark"], seg=10, bevel=0)
    s.box((0.6, 0.3, 0.16), (1.75, -1.2, 1.06), M["dark"], 0.02)
    for x in (1.58, 1.92):
        s.cyl(0.05, 0.04, (x, -1.2, 1.15), M["glow"], seg=12, bevel=0)
    led = signal_tower(s, M, 1.2, 0.7, 4.66, 0.6)
    s.obj(c, root)
    empty("mf-led", c, led, root)
    # coulisseau (animé) : tablier, outil supérieur, tige de vérin
    ram = empty("mf-ram", c, (0, 0, 2.9), root)
    r = Part("mf-ram")
    r.box((1.86, 1.4, 0.6), (0, 0, 0), M["dark"], 0.04)
    r.box((1.0, 0.8, 0.25), (0, 0, -0.425), M["metal"], 0.02)
    r.cyl(0.17, 1.1, (0, 0, 0.85), M["metal"], seg=16, bevel=0.01)
    r.obj(c, ram)
    keys(ram, "location", [(1, 2.9), (14, 2.9), (24, 2.06), (32, 2.06), (50, 2.9), (60, 2.9)], index=2)
    return c


# ---------------------------------------------------------------- convoyeur
def build_convoyeur(M):
    c = collection("MF_Convoyeur")
    root = empty("mf-convoyeur", c)
    s = Part("mf-convoyeur")
    for y in (-0.56, 0.56):
        s.box((6.2, 0.12, 0.26), (0, y, 0.86), M["accent"], 0.02)
        s.box((6.0, 0.04, 0.12), (0, y * 0.93, 1.04), M["metal"], 0.01)
    s.box((5.96, 1.0, 0.06), (0, 0, 0.9), M["rubber"], 0.01)
    for x in (-3.0, 3.0):
        s.cyl(0.13, 1.0, (x, 0, 0.86), M["metal"], axis="Y", seg=16)
    for x in (-2.7, -0.9, 0.9, 2.7):
        for y in (-0.5, 0.5):
            s.box((0.1, 0.1, 0.74), (x, y, 0.37), M["dark"], 0.01)
            s.box((0.26, 0.2, 0.03), (x, y, 0.015), M["dark"], 0.005)
        s.box((0.08, 1.0, 0.08), (x, 0, 0.3), M["dark"], 0.01)
    # motoréducteur côté sortie
    s.cyl(0.17, 0.42, (2.75, -0.86, 0.62), M["dark"], axis="Y", seg=16)
    s.box((0.34, 0.3, 0.34), (2.75, -0.62, 0.7), M["dark"], 0.02)
    s.cyl(0.18, 0.04, (2.75, -1.08, 0.62), M["metal"], axis="Y", seg=16)
    # cellule de détection en sortie + colonne lumineuse côté entrée
    for y in (-0.7, 0.7):
        s.box((0.06, 0.06, 0.5), (2.5, y, 1.2), M["dark"], 0.005)
        s.box((0.1, 0.1, 0.12), (2.5, y, 1.4), M["safety"], 0.01)
    s.box((0.3, 0.3, 0.4), (-3.3, 0.75, 0.2), M["dark"], 0.02)
    led = signal_tower(s, M, -3.3, 0.75, 0.4, 1.3)
    s.obj(c, root)
    empty("mf-led", c, led, root)
    # trois colis qui défilent, décalés d'un tiers de cycle
    N, L = 96, 2.85
    for k in range(3):
        e = empty(f"mf-part-{k + 1}", c, (0, 0, 1.08), root)
        p = Part(f"mf-part-{k + 1}")
        p.box((0.56, 0.44, 0.32), (0, 0, 0), M["part"], 0.025)
        p.box((0.57, 0.08, 0.005), (0, 0, 0.162), M["safety"], 0)
        p.obj(c, e)
        for f in range(1, N + 2):
            t = ((f - 1) + k * N / 3) % N / N
            e.location = (-L + 2 * L * t, 0, 1.08)
            sc = max(0.0, min(1.0, t / 0.05, (1 - t) / 0.05))
            e.scale = (sc, sc, sc) if sc > 0 else (0.001, 0.001, 0.001)
            e.keyframe_insert("location", frame=f)
            e.keyframe_insert("scale", frame=f)
        for fc in _fcurves(e.animation_data.action):
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
    return c


def setup_scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    bpy.context.window.scene = sc
    sc.render.fps = 24
    sc.frame_start, sc.frame_end = 1, 192
    w = bpy.data.worlds.get("MF_World")
    if w:
        sc.world = w
    if not sc.objects.get("MF_Sun"):
        sun = bpy.data.objects.new("MF_Sun", bpy.data.lights.new("MF_Sun", "SUN"))
        sun.data.energy = 3.0
        sun.rotation_euler = (math.radians(50), 0, math.radians(35))
        sc.collection.objects.link(sun)
    if not sc.objects.get("MF_Cam"):
        cam = bpy.data.objects.new("MF_Cam", bpy.data.cameras.new("MF_Cam"))
        sc.collection.objects.link(cam)
        sc.camera = cam
    return sc


def build_all():
    sc = setup_scene()
    M = materials()
    cols = [build_four(M), build_presse(M), build_convoyeur(M)]
    # présentation côte à côte pour les aperçus
    for col, x in zip(cols, (-7.5, 0.5, 7.0)):
        for o in col.objects:
            if o.parent is None:
                o.location.x = x
    cam = sc.objects["MF_Cam"]
    cam.location = (0, -22, 9)
    cam.rotation_euler = (math.radians(72), 0, 0)
    cam.data.lens = 38
    out = []
    for col in cols:
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == "MESH")
        out.append(f"{col.name}: {tris} triangles, {sum(o.type == 'MESH' for o in col.objects)} maillages")
    return "\n".join(out)
